import { AppError } from '../errors.js';
import {
  MANDI_CATALOG,
  MANDI_CATEGORIES,
  MANDI_MIN_DATE,
  MANDI_STATE_IDS,
  isValidMandiDate,
  matchMandiCommodity,
  matchMandiStateIds,
  mandiStateName,
} from './mandiCatalog.js';

// Mandi Bhav data comes from the data.gov.in "Current Daily Price of Various
// Commodities from Various Markets (Mandi)" resource published by the Ministry
// of Agriculture and Farmers Welfare (Agmarknet). The feed is a single daily
// snapshot for the whole country, so the service:
//   - fetches every page once per TTL (6 hours by default) in one single-flight
//     job and aggregates modal/min/max rates per state and catalog item
//   - stores one small PostgreSQL row per snapshot date under a `dgov:` key
//     prefix (plus a `meta` row with the feed anchor date), never mixing with
//     older cache rows
//   - serves the latest snapshot for state requests and saved snapshots for
//     calendar dates; data.gov.in publishes only current-day prices, so a past
//     date is available only if this server saved that day before
//   - keeps serving the last saved snapshot with an honest notice when the live
//     feed is keyword-rejected, busy or unreachable

const PAGE_LIMIT = 1000;
const PAGE_CONCURRENCY = 3;
const MAX_PAGES = 40;
const MAX_RECORDS = 40000;
const PROGRESS_WAIT_MS = 1500;
const REFRESH_RETRY_COOLDOWN_MS = 60 * 1000;
const RATE_LIMIT_RETRY_MINUTES = 5;
const SOURCE_NAME = 'data.gov.in';
const DEFAULT_BASE_URL = 'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070';

const MESSAGES = Object.freeze({
  notConfigured: 'Mandi Bhav is not configured on this server yet. Add DATA_GOV_API_KEY to the server environment and restart.',
  keyInvalid: 'The data.gov.in API key was rejected. Check DATA_GOV_API_KEY on the server.',
  unavailable: 'Mandi prices are not available right now. Please try again shortly.',
  busy: 'The data.gov.in mandi price feed is busy right now.',
});

class MandiUpstreamError extends Error {
  constructor(kind, message, { status = 0, retryAfterSeconds = null } = {}) {
    super(message);
    this.name = 'MandiUpstreamError';
    this.kind = kind;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function cleanNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function retryMinutesFrom(error) {
  if (!error || !error.retryAfterSeconds) return RATE_LIMIT_RETRY_MINUTES;
  return Math.max(1, Math.ceil(error.retryAfterSeconds / 60));
}

function retryText(minutes) {
  return minutes ? `in about ${minutes} minute${minutes === 1 ? '' : 's'}` : 'a little later';
}

// data.gov.in returns records[].arrival_date as DD/MM/YYYY.
export function parseDataGovDate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return isValidMandiDate(iso) ? iso : null;
}

export function extractDataGovRecords(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.records)) return payload.records;
  return null;
}

export function normalizeDataGovRecords(records) {
  if (!Array.isArray(records)) return [];
  const normalized = [];
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    const date = parseDataGovDate(record.arrival_date);
    if (!date) continue;
    const modalRaw = cleanNumber(record.modal_price);
    if (modalRaw === null || modalRaw <= 0) continue;
    const minRaw = cleanNumber(record.min_price);
    const maxRaw = cleanNumber(record.max_price);
    let min = minRaw !== null && minRaw > 0 ? round2(minRaw) : null;
    let max = maxRaw !== null && maxRaw > 0 ? round2(maxRaw) : null;
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    const stateIds = matchMandiStateIds(record.state);
    if (!stateIds.length) continue;
    const commodity = matchMandiCommodity(record.commodity);
    if (!commodity) continue;
    normalized.push({
      date,
      stateIds,
      itemId: commodity.itemId,
      form: commodity.form,
      modal: round2(modalRaw),
      min,
      max,
    });
  }
  return normalized;
}

function summarizeGroup(rows) {
  let latest = '';
  for (const row of rows) {
    if (row.date > latest) latest = row.date;
  }
  const dayRows = rows.filter((row) => row.date === latest);
  let modalSum = 0;
  let min = null;
  let max = null;
  for (const row of dayRows) {
    modalSum += row.modal;
    if (row.min !== null && (min === null || row.min < min)) min = row.min;
    if (row.max !== null && (max === null || row.max > max)) max = row.max;
  }
  return {
    modal: round2(modalSum / dayRows.length),
    min,
    max,
    date: latest,
  };
}

// Collapse the daily records into per-state and All India (state 0) quotes for
// the latest arrival date in the feed. When both whole and split/dal forms of a
// pulse are present, whole-grain rows win.
export function buildDataGovSnapshot(records) {
  const rawRecords = Array.isArray(records) ? records : [];
  let anchorDate = null;
  for (const record of rawRecords) {
    if (!record || typeof record !== 'object') continue;
    const date = parseDataGovDate(record.arrival_date);
    if (!date) continue;
    const modal = cleanNumber(record.modal_price);
    if (modal === null || modal <= 0) continue;
    if (!anchorDate || date > anchorDate) anchorDate = date;
  }
  if (!anchorDate) {
    return { anchorDate: null, quotes: {}, matched: 0, total: rawRecords.length };
  }

  const rows = normalizeDataGovRecords(rawRecords).filter((row) => row.date === anchorDate);
  const groups = new Map();
  for (const row of rows) {
    for (const stateId of new Set([0, ...row.stateIds])) {
      const key = `${stateId}:${row.itemId}`;
      let list = groups.get(key);
      if (!list) {
        list = [];
        groups.set(key, list);
      }
      list.push(row);
    }
  }

  const quotes = {};
  for (const [key, list] of groups) {
    const [stateId, itemId] = key.split(':');
    const primary = list.filter((row) => row.form === 'primary');
    const pool = primary.length ? primary : list;
    if (!quotes[stateId]) quotes[stateId] = {};
    quotes[stateId][itemId] = summarizeGroup(pool);
  }

  return { anchorDate, quotes, matched: rows.length, total: rawRecords.length };
}

export function toMandiAppError(error, { retryMinutes = null } = {}) {
  if (error instanceof AppError) return error;
  const kind = error instanceof MandiUpstreamError ? error.kind : 'unavailable';
  const safe = { expose: true };
  if (kind === 'not_configured') return new AppError(503, 'MANDI_NOT_CONFIGURED', MESSAGES.notConfigured, safe);
  if (kind === 'key_invalid') return new AppError(503, 'MANDI_KEY_INVALID', MESSAGES.keyInvalid, safe);
  if (kind === 'rate_limited') {
    const wait = retryMinutes
      ? ` Please try again in about ${retryMinutes} minute${retryMinutes === 1 ? '' : 's'}.`
      : ' Please try again shortly.';
    return new AppError(503, 'MANDI_BUSY', `${MESSAGES.busy}${wait}`, safe);
  }
  return new AppError(503, 'MANDI_UNAVAILABLE', MESSAGES.unavailable, safe);
}

function dateAfterFeedError(anchorDate) {
  return new AppError(
    400,
    'MANDI_DATE_AFTER_FEED',
    `Mandi rates are only available up to ${anchorDate}. Choose that date or an earlier day.`,
    { fields: { date: `Choose a date on or before ${anchorDate}.` } },
  );
}

function dateNotArchivedError(date) {
  return new AppError(
    404,
    'MANDI_DATE_NOT_ARCHIVED',
    `Mandi rates for ${date} were not saved. data.gov.in publishes only the current day's prices, so pick the latest available day or a day already saved on this board.`,
    { expose: true },
  );
}

function parseRetryAfter(headers, reference) {
  const raw = headers && typeof headers.get === 'function' ? headers.get('retry-after') : null;
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(3600, Math.ceil(seconds));
  const at = Date.parse(raw);
  if (Number.isFinite(at) && at > reference.getTime()) {
    return Math.min(3600, Math.ceil((at - reference.getTime()) / 1000));
  }
  return null;
}

function isAuthRejectionPayload(payload) {
  const text = `${payload?.error || ''} ${payload?.message || ''}`.toLowerCase();
  return /key|auth|authoris|authoriz/.test(text);
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function createMandiService({
  config,
  db,
  logger = null,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  refreshWaitMs = PROGRESS_WAIT_MS,
} = {}) {
  const apiKey = (config?.mandi?.apiKey || '').trim();
  const baseUrl = (config?.mandi?.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = Number(config?.mandi?.timeoutMs) || 30000;
  const ttlMs = Math.max(5, Number(config?.mandi?.cacheTtlMinutes) || 360) * 60000;
  const archiveTtlMs = Math.max(ttlMs, Math.max(1, Number(config?.mandi?.archiveTtlDays) || 30) * 86400000);
  const namespace = String(config?.mandi?.cacheNamespace || 'v1').replace(/[^a-zA-Z0-9_-]/g, '') || 'v1';
  const configured = Boolean(apiKey);

  if (config?.mandi?.legacyKeyAlias) {
    logger?.warn(
      { event: 'mandi.legacy_key_alias' },
      'CEDA_API_KEY is set; prefer DATA_GOV_API_KEY for the data.gov.in key',
    );
  }

  const metaKey = `dgov:${namespace}:meta`;
  const dayPrefix = `dgov:${namespace}:day:`;
  const dayKey = (date) => `${dayPrefix}${date}`;

  // The key travels in the data.gov.in query string; strip it from any error
  // text before it reaches a log line.
  function redact(text) {
    const value = String(text || '');
    return apiKey ? value.split(apiKey).join('[redacted]') : value;
  }

  // In-memory mirror so a flaky database write or read never loses data that
  // this process already fetched.
  const memoryRows = new Map();
  let refreshJob = null;
  let lastRefresh = null;

  function rowFromDb(row) {
    return {
      payload: row.payload,
      expiresAt: row.expires_at instanceof Date ? row.expires_at : new Date(row.expires_at),
      fetchedAt: row.fetched_at instanceof Date ? row.fetched_at : new Date(row.fetched_at),
    };
  }

  function isFreshRow(row, reference = now()) {
    if (!row) return false;
    const expiresMs = row.expiresAt instanceof Date ? row.expiresAt.getTime() : Date.parse(row.expiresAt);
    return Number.isFinite(expiresMs) && expiresMs > reference.getTime();
  }

  function validAnchor(meta) {
    const value = meta?.anchorDate;
    return typeof value === 'string' && isValidMandiDate(value) ? value : null;
  }

  async function storeRow(key, payload, expiresAt) {
    const row = { payload, expiresAt, fetchedAt: now() };
    memoryRows.set(key, row);
    try {
      await db.query(
        `INSERT INTO mandi_price_cache (cache_key, payload, fetched_at, expires_at)
         VALUES ($1, $2::jsonb, NOW(), $3)
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload,
           fetched_at = NOW(),
           expires_at = EXCLUDED.expires_at`,
        [key, JSON.stringify(payload), expiresAt],
      );
    } catch (error) {
      logger?.warn({ event: 'mandi.cache_write_failed', key, err: error?.message }, 'could not persist mandi cache row');
    }
    return row;
  }

  async function readRow(key) {
    let row = memoryRows.get(key) || null;
    try {
      const result = await db.query(
        'SELECT payload, fetched_at, expires_at FROM mandi_price_cache WHERE cache_key = $1',
        [key],
      );
      const dbRow = result.rows?.[0];
      if (dbRow) {
        const parsed = rowFromDb(dbRow);
        if (!row || parsed.fetchedAt.getTime() >= row.fetchedAt.getTime()) row = parsed;
      }
    } catch (error) {
      logger?.warn({ event: 'mandi.cache_read_failed', key, err: error?.message }, 'could not read mandi cache');
    }
    if (row) memoryRows.set(key, row);
    return row;
  }

  async function readAvailableDates(reference) {
    const dates = new Set();
    for (const [key, row] of memoryRows) {
      if (!key.startsWith(dayPrefix) || !isFreshRow(row, reference)) continue;
      const date = key.slice(dayPrefix.length);
      if (isValidMandiDate(date)) dates.add(date);
    }
    try {
      const result = await db.query(
        'SELECT cache_key, expires_at FROM mandi_price_cache WHERE cache_key LIKE $1',
        [`${dayPrefix}%`],
      );
      for (const entry of result.rows || []) {
        const key = entry.cache_key;
        if (typeof key !== 'string' || !key.startsWith(dayPrefix)) continue;
        const date = key.slice(dayPrefix.length);
        if (!isValidMandiDate(date)) continue;
        const expires = entry.expires_at instanceof Date ? entry.expires_at : new Date(entry.expires_at);
        if (!Number.isFinite(expires.getTime()) || expires.getTime() <= reference.getTime()) continue;
        dates.add(date);
      }
    } catch (error) {
      logger?.warn({ event: 'mandi.cache_read_failed', key: dayPrefix, err: error?.message }, 'could not read mandi archive dates');
    }
    return [...dates].sort();
  }

  // -------------------------------------------------------------------------
  // data.gov.in client
  // -------------------------------------------------------------------------

  async function fetchDataGovPage(offset, limit) {
    if (!configured) throw new MandiUpstreamError('not_configured', 'DATA_GOV_API_KEY is missing');
    const url = new URL(baseUrl);
    url.searchParams.set('api-key', apiKey);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    let response;
    try {
      response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new MandiUpstreamError('unavailable', redact(error?.message) || 'data.gov.in request failed');
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (response.status === 429) {
      throw new MandiUpstreamError('rate_limited', 'data.gov.in returned HTTP 429', {
        status: 429,
        retryAfterSeconds: parseRetryAfter(response.headers, now()),
      });
    }
    if (response.status === 401 || response.status === 403) {
      throw new MandiUpstreamError('key_invalid', `data.gov.in rejected the API key (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    if (response.status === 400 && isAuthRejectionPayload(payload)) {
      throw new MandiUpstreamError('key_invalid', 'data.gov.in rejected the API key (HTTP 400)', { status: 400 });
    }
    if (!response.ok) {
      throw new MandiUpstreamError('unavailable', `data.gov.in returned HTTP ${response.status}`, {
        status: response.status,
      });
    }
    const records = extractDataGovRecords(payload);
    if (records === null) {
      throw new MandiUpstreamError('unavailable', 'data.gov.in returned an unexpected response shape', {
        status: response.status,
      });
    }
    return {
      records,
      total: cleanNumber(payload?.total),
      updatedAt: typeof payload?.updated_date === 'string' ? payload.updated_date : null,
    };
  }

  async function fetchDataset() {
    const first = await fetchDataGovPage(0, PAGE_LIMIT);
    if (!first.records.length) {
      throw new MandiUpstreamError('unavailable', 'data.gov.in returned no mandi records');
    }
    const total = first.total !== null && first.total >= 0 ? Math.trunc(first.total) : first.records.length;
    if (total > MAX_RECORDS) {
      throw new MandiUpstreamError('unavailable', 'data.gov.in dataset is larger than the supported limit');
    }
    const records = [...first.records];
    let updatedAt = first.updatedAt;
    const pageCount = Math.max(1, Math.min(MAX_PAGES, Math.ceil(total / PAGE_LIMIT)));
    if (pageCount > 1) {
      const offsets = [];
      for (let page = 1; page < pageCount; page += 1) offsets.push(page * PAGE_LIMIT);
      const pages = await mapWithConcurrency(offsets, PAGE_CONCURRENCY, (offset) => fetchDataGovPage(offset, PAGE_LIMIT));
      for (const page of pages) {
        records.push(...page.records);
        if (!updatedAt && page.updatedAt) updatedAt = page.updatedAt;
      }
    }
    if (records.length > MAX_RECORDS) {
      throw new MandiUpstreamError('unavailable', 'data.gov.in dataset is larger than the supported limit');
    }
    return { records, total, pages: pageCount, updatedAt };
  }

  async function refreshDataset() {
    const fetched = await fetchDataset();
    const snapshot = buildDataGovSnapshot(fetched.records);
    if (!snapshot.anchorDate) {
      throw new MandiUpstreamError('unavailable', 'data.gov.in returned no dated mandi records');
    }
    const fetchedAt = now();
    const dayPayload = {
      date: snapshot.anchorDate,
      quotes: snapshot.quotes,
      counts: { records: snapshot.total, matched: snapshot.matched, fetched: fetched.records.length },
      updatedAt: fetched.updatedAt,
      fetchedAt: fetchedAt.toISOString(),
    };
    await storeRow(dayKey(snapshot.anchorDate), dayPayload, new Date(fetchedAt.getTime() + archiveTtlMs));
    const metaPayload = {
      anchorDate: snapshot.anchorDate,
      records: snapshot.total,
      matched: snapshot.matched,
      pages: fetched.pages,
      updatedAt: fetched.updatedAt,
      fetchedAt: fetchedAt.toISOString(),
    };
    await storeRow(metaKey, metaPayload, new Date(fetchedAt.getTime() + ttlMs));
    return {
      anchorDate: snapshot.anchorDate,
      records: snapshot.total,
      matched: snapshot.matched,
      pages: fetched.pages,
      fetchedAt: fetchedAt.toISOString(),
    };
  }

  function startRefresh() {
    if (refreshJob) return refreshJob;
    const job = Promise.resolve()
      .then(async () => {
        try {
          const result = await refreshDataset();
          const outcome = { ok: true, ...result, keyInvalid: false, rateLimited: false, unavailable: false };
          lastRefresh = { at: now().getTime(), summary: outcome };
          return outcome;
        } catch (error) {
          const kind = error instanceof MandiUpstreamError ? error.kind : 'unavailable';
          const summary = {
            ok: false,
            keyInvalid: kind === 'key_invalid',
            rateLimited: kind === 'rate_limited',
            unavailable: kind !== 'key_invalid' && kind !== 'rate_limited',
            retryMinutes: kind === 'rate_limited' ? retryMinutesFrom(error) : null,
            error: redact(error?.message) || 'refresh failed',
          };
          lastRefresh = { at: now().getTime(), summary };
          logger?.warn(
            { event: 'mandi.refresh_failed', kind, err: redact(error?.message) },
            'mandi refresh failed',
          );
          return summary;
        }
      })
      .finally(() => {
        if (refreshJob === job) refreshJob = null;
      });
    refreshJob = job;
    return job;
  }

  function currentRetryMinutes() {
    const summary = lastRefresh?.summary;
    if (!summary?.rateLimited || !summary.retryMinutes) return null;
    const elapsed = now().getTime() - lastRefresh.at;
    const remainingMs = summary.retryMinutes * 60000 - elapsed;
    return remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 60000)) : null;
  }

  function refreshCooling() {
    if (!lastRefresh || lastRefresh.summary.ok) return false;
    const retryMs = lastRefresh.summary.rateLimited
      ? Math.max(REFRESH_RETRY_COOLDOWN_MS, (lastRefresh.summary.retryMinutes || 1) * 60000)
      : REFRESH_RETRY_COOLDOWN_MS;
    return now().getTime() - lastRefresh.at < retryMs;
  }

  async function waitForRefresh(job) {
    if (!job || refreshWaitMs <= 0) return null;
    let timer = null;
    try {
      return await Promise.race([
        job,
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(null), refreshWaitMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // -------------------------------------------------------------------------
  // Overview
  // -------------------------------------------------------------------------

  function failureAppError(summary) {
    if (summary?.keyInvalid) {
      return new AppError(503, 'MANDI_KEY_INVALID', MESSAGES.keyInvalid, { expose: true });
    }
    if (summary?.rateLimited) {
      return toMandiAppError(new MandiUpstreamError('rate_limited', 'data.gov.in rate limited'), {
        retryMinutes: currentRetryMinutes() || summary.retryMinutes || null,
      });
    }
    return new AppError(503, 'MANDI_UNAVAILABLE', MESSAGES.unavailable, { expose: true });
  }

  function unavailableItem(item) {
    return {
      id: item.id,
      name: item.name,
      localName: item.localName,
      category: item.category,
      image: item.image,
      imageAlt: item.imageAlt,
      credit: item.credit,
      status: 'unavailable',
      stale: false,
      price: null,
      arrival: null,
    };
  }

  function buildItems(dayPayload, state, stale) {
    const quotes = dayPayload?.quotes?.[String(state)] || {};
    return MANDI_CATALOG.map((item) => {
      const quote = quotes[item.id];
      const modal = cleanNumber(quote?.modal);
      const date = typeof quote?.date === 'string' && isValidMandiDate(quote.date) ? quote.date : null;
      if (modal === null || modal <= 0 || !date) {
        return {
          id: item.id,
          name: item.name,
          localName: item.localName,
          category: item.category,
          image: item.image,
          imageAlt: item.imageAlt,
          credit: item.credit,
          status: 'empty',
          stale,
          price: null,
          arrival: null,
        };
      }
      const minRaw = cleanNumber(quote.min);
      const maxRaw = cleanNumber(quote.max);
      let min = minRaw !== null && minRaw > 0 ? round2(minRaw) : null;
      let max = maxRaw !== null && maxRaw > 0 ? round2(maxRaw) : null;
      if (min !== null && max !== null && min > max) [min, max] = [max, min];
      return {
        id: item.id,
        name: item.name,
        localName: item.localName,
        category: item.category,
        image: item.image,
        imageAlt: item.imageAlt,
        credit: item.credit,
        status: 'ok',
        stale,
        price: { modal: round2(modal), min, max, date },
        arrival: null,
      };
    });
  }

  function buildNotice({ selectedDate, refreshing, failedOutcome }) {
    const date = selectedDate || null;
    if (refreshing) {
      if (failedOutcome) return null;
      return date
        ? `Showing the last saved prices for ${date} while fresh rates load from data.gov.in.`
        : `Showing the last saved prices for this state while fresh rates load from data.gov.in.`;
    }
    if (!failedOutcome) return null;
    const when = retryText(failedOutcome.retryMinutes);
    if (failedOutcome.keyInvalid) {
      return date
        ? `Showing the last saved prices for ${date}. data.gov.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated.`
        : `Showing the last saved prices for this state. data.gov.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated.`;
    }
    if (failedOutcome.rateLimited) {
      return date
        ? `The data.gov.in mandi price feed is busy right now. Showing the last saved prices for ${date}; refresh again ${when}.`
        : `The data.gov.in mandi price feed is busy right now. Showing the last saved prices for this state; refresh again ${when}.`;
    }
    return date
      ? `Showing the last saved prices for ${date}. The live data.gov.in feed could not be reached just now; saved rates remain available.`
      : `Showing the last saved prices for this state. The live data.gov.in feed could not be reached just now; saved rates remain available.`;
  }

  function loadingNotice(state, selectedDate) {
    const stateName = mandiStateName(state);
    return selectedDate
      ? `Fetching mandi rates for ${stateName} on ${selectedDate} from data.gov.in. Cards fill in as each anaaj arrives.`
      : `Fetching the latest mandi rates for ${stateName} from data.gov.in. Cards fill in as each anaaj arrives.`;
  }

  function assembleBoard({
    state,
    selectedDate = null,
    anchorDate = null,
    availableDates = [],
    dayPayload = null,
    dayRow = null,
    stale = false,
    refreshing = false,
    partial = false,
    notice = null,
  }) {
    const items = dayPayload
      ? buildItems(dayPayload, state, stale)
      : MANDI_CATALOG.map(unavailableItem);
    let dataAsOf = null;
    for (const item of items) {
      if (item.price?.date && (!dataAsOf || item.price.date > dataAsOf)) dataAsOf = item.price.date;
    }
    const fetchedAt = dayPayload?.fetchedAt
      || (dayRow?.fetchedAt instanceof Date ? dayRow.fetchedAt.toISOString() : null);
    return {
      configured: true,
      provider: 'data-gov-in',
      state: { id: state, name: mandiStateName(state) },
      source: {
        name: SOURCE_NAME,
        priceNote: 'Daily modal (most common) rate per quintal in rupees from the Ministry of Agriculture and Farmers Welfare (Agmarknet) on data.gov.in.',
      },
      categories: MANDI_CATEGORIES,
      selectedDate,
      feedAnchorDate: anchorDate || null,
      availableDates: availableDates || [],
      dataAsOf,
      fetchedAt,
      stale,
      partial,
      refreshing,
      notice,
      items,
    };
  }

  async function getOverview({ stateId = 0, date = null } = {}) {
    if (!configured) {
      throw new AppError(503, 'MANDI_NOT_CONFIGURED', MESSAGES.notConfigured, { expose: true });
    }
    const state = Number(stateId);
    if (!Number.isInteger(state) || !MANDI_STATE_IDS.has(state)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid state.', {
        fields: { state: 'Choose a valid state.' },
      });
    }
    const selectedDate = date === null || date === undefined ? null : date;
    if (selectedDate !== null && (!isValidMandiDate(selectedDate) || selectedDate < MANDI_MIN_DATE)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid date.', {
        fields: { date: 'Choose a valid date.' },
      });
    }

    async function readView() {
      const metaRow = await readRow(metaKey);
      const reference = now();
      const metaFresh = isFreshRow(metaRow, reference);
      const meta = metaRow?.payload || null;
      const metaAnchor = validAnchor(meta);
      const availableDates = await readAvailableDates(reference);
      const anchorDate = metaAnchor || availableDates[availableDates.length - 1] || null;
      let lookupDate = null;
      if (selectedDate !== null) {
        lookupDate = anchorDate && selectedDate < anchorDate ? selectedDate : (anchorDate || selectedDate);
      } else if (anchorDate) {
        lookupDate = anchorDate;
      }
      const dayRow = lookupDate ? await readRow(dayKey(lookupDate)) : null;
      return { reference, metaRow, metaFresh, meta, metaAnchor, anchorDate, availableDates, dayRow };
    }

    let view = await readView();
    let outcome = null;
    let refreshTried = false;

    let needRefresh = !view.metaFresh;
    if (!needRefresh && view.anchorDate) {
      const onCurrentSnapshot = selectedDate === null || selectedDate === view.anchorDate;
      if (onCurrentSnapshot && !isFreshRow(view.dayRow, view.reference)) needRefresh = true;
    }

    // A saved past day is immutable, so return it immediately instead of waiting
    // on a live feed refresh. If the meta snapshot is stale, refresh in the
    // background so the latest board still gets updated for later requests.
    if (
      selectedDate !== null &&
      view.anchorDate &&
      selectedDate < view.anchorDate &&
      isFreshRow(view.dayRow, view.reference) &&
      typeof view.dayRow?.payload?.date === 'string'
    ) {
      if (needRefresh && !refreshJob && !refreshCooling()) startRefresh();
      return assembleBoard({
        state,
        selectedDate,
        anchorDate: view.anchorDate,
        availableDates: view.availableDates,
        dayPayload: view.dayRow.payload,
        dayRow: view.dayRow,
        stale: false,
        refreshing: false,
        partial: false,
        notice: null,
      });
    }

    if (needRefresh) {
      refreshTried = true;
      let job = refreshJob;
      if (!job && !refreshCooling()) job = startRefresh();
      if (job) {
        outcome = await waitForRefresh(job);
        if (!outcome && !refreshJob) outcome = lastRefresh?.summary || null;
      } else {
        outcome = lastRefresh?.summary || null;
      }
      if (outcome || refreshJob) view = await readView();
    }

    let refreshing = Boolean(refreshJob);
    if (!refreshing && refreshTried && !outcome && lastRefresh) outcome = lastRefresh.summary;
    const failedOutcome = outcome && outcome.ok === false ? outcome : null;
    const { anchorDate, availableDates, dayRow } = view;

    // Not enough info yet: start/refresh in progress.
    if (selectedDate !== null) {
      if (anchorDate && selectedDate > anchorDate) {
        if (refreshing) {
          return assembleBoard({
            state,
            selectedDate,
            anchorDate,
            availableDates,
            refreshing: true,
            partial: true,
            notice: loadingNotice(state, selectedDate),
          });
        }
        throw dateAfterFeedError(anchorDate);
      }
      if (!anchorDate) {
        if (refreshing) {
          return assembleBoard({
            state,
            selectedDate,
            availableDates,
            refreshing: true,
            partial: true,
            notice: loadingNotice(state, selectedDate),
          });
        }
        throw failureAppError(failedOutcome);
      }
      const isArchive = selectedDate < anchorDate;
      const dayFresh = isFreshRow(dayRow, view.reference);
      if (isArchive) {
        if (!dayFresh || typeof dayRow?.payload?.date !== 'string') throw dateNotArchivedError(selectedDate);
        return assembleBoard({
          state,
          selectedDate,
          anchorDate,
          availableDates,
          dayPayload: dayRow.payload,
          dayRow,
          stale: false,
          refreshing: false,
          partial: false,
          notice: null,
        });
      }
      // selectedDate === anchorDate (current snapshot)
      if (!dayFresh) {
        if (refreshing) {
          return assembleBoard({
            state,
            selectedDate,
            anchorDate,
            availableDates,
            refreshing: true,
            partial: true,
            notice: loadingNotice(state, selectedDate),
          });
        }
        throw failureAppError(failedOutcome);
      }
      const stale = !view.metaFresh || Boolean(failedOutcome) || refreshing;
      return assembleBoard({
        state,
        selectedDate,
        anchorDate,
        availableDates,
        dayPayload: dayRow.payload,
        dayRow,
        stale,
        refreshing,
        partial: false,
        notice: buildNotice({ selectedDate, refreshing, failedOutcome }),
      });
    }

    if (!anchorDate) {
      if (refreshing) {
        return assembleBoard({
          state,
          availableDates,
          refreshing: true,
          partial: true,
          notice: loadingNotice(state, null),
        });
      }
      throw failureAppError(failedOutcome);
    }
    const dayFresh = isFreshRow(dayRow, view.reference);
    if (!dayFresh || typeof dayRow?.payload?.date !== 'string') {
      if (refreshing) {
        return assembleBoard({
          state,
          anchorDate,
          availableDates,
          refreshing: true,
          partial: true,
          notice: loadingNotice(state, null),
        });
      }
      throw failureAppError(failedOutcome);
    }
    const stale = !view.metaFresh || Boolean(failedOutcome) || refreshing;
    return assembleBoard({
      state,
      anchorDate,
      availableDates,
      dayPayload: dayRow.payload,
      dayRow,
      stale,
      refreshing,
      partial: false,
      notice: buildNotice({ selectedDate: null, refreshing, failedOutcome }),
    });
  }

  return {
    configured,
    provider: 'data-gov-in',
    getOverview,
    getRetryMinutes: () => currentRetryMinutes(),
  };
}
