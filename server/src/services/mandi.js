import { AppError } from '../errors.js';
import {
  MANDI_CATALOG,
  MANDI_CATEGORIES,
  MANDI_STATE_IDS,
  mandiItemById,
  mandiStateName,
} from './mandiCatalog.js';
import { mandiDistrictsForState } from './mandiDistricts.js';

// Mandi Bhav data comes from CEDA Agmarknet, which allows only 40 requests per
// hour per key. Everything here is built around that budget:
//   - prices are cached in PostgreSQL per state + catalog item (6 hour TTL by default)
//   - one refresh discovers the latest available feed date ("anchor") and then
//     fetches every missing/stale item inside one window ending at that date
//   - every item is persisted as soon as it arrives, so an interrupted refresh
//     resumes from where it stopped instead of starting over
//   - quota headers are tracked and persisted; arrival (quantity) data is only
//     fetched with leftover quota and is the first thing skipped when quota is low
//   - stale cached rows are served instead of failing when the feed is busy

const IST_OFFSET_MINUTES = 330;
const ANCHOR_PROBE_WINDOW_DAYS = 365;
const ANCHOR_MAX_PROBE_STEPS = 6;
// CEDA's database queries get slower roughly in proportion to the date range
// (7 days ~ 7-20 s, 30 days ~ 25 s, 90 days ~ 55 s in live probes), so each item
// asks for a recent 30-day window ending at the feed anchor.
const ITEM_WINDOW_DAYS = 30;
const QUANTITY_WINDOW_DAYS = 7;
const DISTRICT_WINDOW_DAYS = 7;
// Bounded parallelism: 4-6 concurrent CEDA queries were handled fine in live
// probes and cut a full 18-item refresh from several minutes to about a minute.
const ITEM_CONCURRENCY = 6;
const QUANTITY_CONCURRENCY = 6;
// A request waits this long for a refresh to finish before returning the
// partially-filled board with `refreshing: true`; the page then polls until the
// background refresh (single-flight) finishes.
const PROGRESS_WAIT_MS = 1500;
const REFRESH_RETRY_COOLDOWN_MS = 60 * 1000;
// Arrival quantities are the first thing skipped when quota is tight: keep
// enough requests in hand for one full state price refresh plus buffer.
const QUANTITY_RESERVE = 20;
const DEFAULT_QUOTA_LIMIT = 40;
const ANCHOR_GRACE_MS = 30 * 60 * 1000;
const ANCHOR_EMPTY_TTL_MS = 30 * 60 * 1000;
const MAX_CONSECUTIVE_FAILURES = 2;

const MESSAGES = Object.freeze({
  notConfigured: 'Mandi Bhav is not configured on this server yet. Add CEDA_API_KEY to the server environment and restart.',
  keyInvalid: 'The CEDA Agmarknet key was rejected. Check CEDA_API_KEY on the server.',
  unavailable: 'Mandi prices are not available right now. Please try again shortly.',
});

class MandiUpstreamError extends Error {
  constructor(kind, message, { status = 0 } = {}) {
    super(message);
    this.name = 'MandiUpstreamError';
    this.kind = kind;
    this.status = status;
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

function istDateString(date) {
  return new Date(date.getTime() + IST_OFFSET_MINUTES * 60000).toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function pickDate(row, keys = ['date', 'price_date', 'arrival_date', 'reported_date']) {
  for (const key of keys) {
    const raw = row?.[key];
    if (typeof raw === 'string') {
      const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) return match[1];
    }
  }
  return null;
}

function pickNumber(row, keys) {
  for (const key of keys) {
    const num = cleanNumber(row?.[key]);
    if (num !== null) return num;
  }
  return null;
}

// CEDA wraps rows in { output: { data: [...] } }. Accept a bare array or a few
// close variants so a harmless envelope change does not take the page down.
export function extractCedaRows(payload) {
  if (Array.isArray(payload)) return payload;
  const candidates = [
    payload?.output?.data,
    payload?.output?.rows,
    payload?.data,
    payload?.rows,
    payload?.result,
  ];
  for (const value of candidates) {
    if (Array.isArray(value)) return value;
  }
  return null;
}

export function normalizePriceRows(rows) {
  if (!Array.isArray(rows)) return [];
  const normalized = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const date = pickDate(row, ['date', 'price_date', 'reported_date']);
    const modal = pickNumber(row, ['modal_price', 'modalPrice', 'modal']);
    if (!date || modal === null || modal <= 0) continue;
    const minRaw = pickNumber(row, ['min_price', 'minPrice', 'min']);
    const maxRaw = pickNumber(row, ['max_price', 'maxPrice', 'max']);
    let min = minRaw !== null && minRaw > 0 ? round2(minRaw) : null;
    let max = maxRaw !== null && maxRaw > 0 ? round2(maxRaw) : null;
    if (min !== null && max !== null && min > max) {
      [min, max] = [max, min];
    }
    normalized.push({
      date,
      modal: round2(modal),
      min,
      max,
    });
  }
  return normalized;
}

// Collapse all rows to the most recent date. If the feed returns several rows
// for one date (for example one per market), their min/max are widened and the
// modal price is averaged.
export function summarizePriceRows(rows) {
  const normalized = normalizePriceRows(rows);
  if (!normalized.length) return null;
  let latest = '';
  for (const row of normalized) {
    if (row.date > latest) latest = row.date;
  }
  const dayRows = normalized.filter((row) => row.date === latest);
  const mins = dayRows.map((row) => row.min).filter((value) => value !== null);
  const maxes = dayRows.map((row) => row.max).filter((value) => value !== null);
  const avgModal = dayRows.reduce((sum, row) => sum + row.modal, 0) / dayRows.length;
  return {
    date: latest,
    modal: round2(avgModal),
    min: mins.length ? Math.min(...mins) : null,
    max: maxes.length ? Math.max(...maxes) : null,
  };
}

export function normalizeQuantityRows(rows) {
  if (!Array.isArray(rows)) return [];
  const normalized = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const date = pickDate(row, ['date', 'arrival_date', 'reported_date']);
    const quantity = pickNumber(row, ['quantity', 'arrival_quantity', 'qty', 'value']);
    if (!date || quantity === null || quantity < 0) continue;
    normalized.push({ date, quantity });
  }
  return normalized;
}

export function summarizeQuantityRows(rows) {
  const normalized = normalizeQuantityRows(rows);
  if (!normalized.length) return null;
  let latest = '';
  for (const row of normalized) {
    if (row.date > latest) latest = row.date;
  }
  const tonnes = normalized
    .filter((row) => row.date === latest)
    .reduce((sum, row) => sum + row.quantity, 0);
  return { date: latest, tonnes: round2(tonnes) };
}

// District-level price rows add census_district_id and market_id to state rows.
export function normalizeDistrictPriceRows(rows) {
  if (!Array.isArray(rows)) return [];
  const normalized = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const date = pickDate(row, ['date', 'price_date', 'reported_date']);
    const modal = pickNumber(row, ['modal_price', 'modalPrice', 'modal']);
    const districtId = pickNumber(row, ['census_district_id', 'district_id', 'districtId']);
    if (!date || modal === null || modal <= 0 || districtId === null || !Number.isInteger(districtId)) continue;
    const minRaw = pickNumber(row, ['min_price', 'minPrice', 'min']);
    const maxRaw = pickNumber(row, ['max_price', 'maxPrice', 'max']);
    let min = minRaw !== null && minRaw > 0 ? round2(minRaw) : null;
    let max = maxRaw !== null && maxRaw > 0 ? round2(maxRaw) : null;
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    const marketRaw = pickNumber(row, ['market_id', 'marketId']);
    normalized.push({
      date,
      modal: round2(modal),
      min,
      max,
      districtId,
      marketId: marketRaw !== null && Number.isInteger(marketRaw) ? marketRaw : null,
    });
  }
  return normalized;
}

export function summarizeDistrictPriceRows(rows, allowedDistrictIds = null) {
  const normalized = normalizeDistrictPriceRows(rows);
  const allowed = allowedDistrictIds ? new Set(allowedDistrictIds) : null;
  const byDistrict = new Map();
  for (const row of normalized) {
    if (allowed && !allowed.has(row.districtId)) continue;
    const entry = byDistrict.get(row.districtId) || { latest: row.date, rows: [] };
    if (row.date > entry.latest) {
      entry.latest = row.date;
      entry.rows = [row];
    } else if (row.date === entry.latest) {
      entry.rows.push(row);
    }
    byDistrict.set(row.districtId, entry);
  }
  return [...byDistrict.entries()].map(([districtId, entry]) => {
    const mins = entry.rows.map((row) => row.min).filter((value) => value !== null);
    const maxes = entry.rows.map((row) => row.max).filter((value) => value !== null);
    const marketIds = new Set(entry.rows.map((row) => row.marketId).filter((value) => value !== null));
    return {
      districtId,
      date: entry.latest,
      modal: round2(entry.rows.reduce((sum, row) => sum + row.modal, 0) / entry.rows.length),
      min: mins.length ? Math.min(...mins) : null,
      max: maxes.length ? Math.max(...maxes) : null,
      markets: marketIds.size || entry.rows.length,
    };
  }).sort((a, b) => a.districtId - b.districtId);
}

export function toMandiAppError(error, { retryMinutes = null } = {}) {
  if (error instanceof AppError) return error;
  const kind = error instanceof MandiUpstreamError ? error.kind : 'unavailable';
  const safe = { expose: true };
  if (kind === 'not_configured') return new AppError(503, 'MANDI_NOT_CONFIGURED', MESSAGES.notConfigured, safe);
  if (kind === 'key_invalid') return new AppError(503, 'MANDI_KEY_INVALID', MESSAGES.keyInvalid, safe);
  if (kind === 'rate_limited') {
    const wait = retryMinutes ? ` Please try again in about ${retryMinutes} minute${retryMinutes === 1 ? '' : 's'}.` : ' Please try again in a little while.';
    return new AppError(
      503,
      'MANDI_BUSY',
      `The Mandi Bhav price feed allows only 40 refreshes an hour and that quota is used up.${wait}`,
      safe,
    );
  }
  return new AppError(503, 'MANDI_UNAVAILABLE', MESSAGES.unavailable, safe);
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
  const baseUrl = (config?.mandi?.baseUrl || 'https://api.ceda.ashoka.edu.in/v1/agmarknet').replace(/\/+$/, '');
  const timeoutMs = config?.mandi?.timeoutMs || 90000;
  const ttlMs = Math.max(5, Number(config?.mandi?.cacheTtlMinutes) || 360) * 60000;
  const namespace = String(config?.mandi?.cacheNamespace || 'v1').replace(/[^a-zA-Z0-9_-]/g, '') || 'v1';
  const configured = Boolean(apiKey);

  const KEY = {
    quota: `quota:${namespace}`,
    // The feed cutoff is a property of the CEDA feed itself, so one anchor is
    // shared by every state. A state with no trades at all gets its own short
    // lived "empty" marker so it never blocks discovery for other states.
    anchor: `anchor:${namespace}`,
    emptyState: (stateId) => `empty:${namespace}:${stateId}`,
    price: (stateId, itemId) => `price:${namespace}:${stateId}:${itemId}`,
    qty: (stateId, itemId) => `qty:${namespace}:${stateId}:${itemId}`,
    dprice: (stateId, itemId) => `dprice:${namespace}:${stateId}:${itemId}`,
    pricePrefix: (stateId) => `price:${namespace}:${stateId}:`,
    qtyPrefix: (stateId) => `qty:${namespace}:${stateId}:`,
    dpricePrefix: (stateId) => `dprice:${namespace}:${stateId}:`,
  };

  // In-memory mirror so a flaky database write or read never loses data that
  // this process already fetched.
  const memoryRows = new Map();
  const inflight = new Map();
  const lastRefresh = new Map();
  let anchorProbe = null;
  let inFlightCalls = 0;

  let quota = { remaining: null, limit: DEFAULT_QUOTA_LIMIT, resetAt: null };
  let quotaLoaded = false;
  let quotaDirty = false;

  // -------------------------------------------------------------------------
  // Quota tracking
  // -------------------------------------------------------------------------

  function currentQuota() {
    if (quota.resetAt) {
      const resetMs = Date.parse(quota.resetAt);
      if (Number.isFinite(resetMs) && now().getTime() >= resetMs) {
        quota = {
          remaining: quota.limit ?? DEFAULT_QUOTA_LIMIT,
          limit: quota.limit ?? DEFAULT_QUOTA_LIMIT,
          resetAt: null,
        };
        quotaDirty = true;
      }
    }
    return quota;
  }

  function quotaExhausted() {
    const current = currentQuota();
    return current.remaining !== null && current.remaining <= 0;
  }

  function retryMinutes() {
    const current = currentQuota();
    if (!current.resetAt) return null;
    const ms = Date.parse(current.resetAt) - now().getTime();
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return Math.max(1, Math.ceil(ms / 60000));
  }

  async function ensureQuotaLoaded() {
    if (quotaLoaded) return;
    quotaLoaded = true;
    try {
      const result = await db.query(
        'SELECT payload FROM mandi_price_cache WHERE cache_key = $1',
        [KEY.quota],
      );
      const payload = result.rows[0]?.payload;
      if (payload && typeof payload === 'object') {
        const remaining = cleanNumber(payload.remaining);
        const limit = cleanNumber(payload.limit);
        quota = {
          remaining: remaining !== null ? Math.max(0, Math.trunc(remaining)) : null,
          limit: limit && limit > 0 ? Math.trunc(limit) : DEFAULT_QUOTA_LIMIT,
          resetAt: typeof payload.resetAt === 'string' ? payload.resetAt : null,
        };
        currentQuota();
      }
    } catch (error) {
      logger?.warn({ event: 'mandi.quota_load_failed', err: error?.message }, 'could not load mandi quota state');
    }
  }

  async function persistQuota() {
    if (!quotaDirty) return;
    quotaDirty = false;
    const snapshot = currentQuota();
    const expiresAt = snapshot.resetAt
      ? new Date(Date.parse(snapshot.resetAt) + 60000)
      : new Date(now().getTime() + 24 * 60 * 60 * 1000);
    try {
      await db.query(
        `INSERT INTO mandi_price_cache (cache_key, payload, fetched_at, expires_at)
         VALUES ($1, $2::jsonb, NOW(), $3)
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload,
           fetched_at = NOW(),
           expires_at = EXCLUDED.expires_at`,
        [
          KEY.quota,
          JSON.stringify({
            remaining: snapshot.remaining,
            limit: snapshot.limit,
            resetAt: snapshot.resetAt,
            observedAt: now().toISOString(),
          }),
          expiresAt,
        ],
      );
    } catch (error) {
      quotaDirty = true;
      logger?.warn({ event: 'mandi.quota_persist_failed', err: error?.message }, 'could not persist mandi quota state');
    }
  }

  function applyQuotaHeaders(response) {
    const headers = response?.headers;
    if (!headers || typeof headers.get !== 'function') return;
    const remaining = cleanNumber(headers.get('ratelimit-remaining'));
    const limit = cleanNumber(headers.get('ratelimit-limit'));
    const resetRaw = cleanNumber(headers.get('ratelimit-reset'));
    currentQuota();
    let changed = false;
    if (limit !== null && limit > 0) {
      const nextLimit = Math.trunc(limit);
      if (nextLimit !== quota.limit) {
        quota.limit = nextLimit;
        changed = true;
      }
    }
    let resetChanged = false;
    if (resetRaw !== null && resetRaw >= 0) {
      // CEDA sends seconds until the window resets; accept an epoch value too.
      const resetMs = resetRaw > 1000000000 ? resetRaw * 1000 : now().getTime() + resetRaw * 1000;
      const previousMs = quota.resetAt ? Date.parse(quota.resetAt) : NaN;
      // A jump forward of more than a minute means the hourly window rolled
      // over; otherwise the same window's slightly jittery reset is kept.
      const newWindow = !Number.isFinite(previousMs) || resetMs > previousMs + 60000;
      if (newWindow) {
        quota.resetAt = new Date(resetMs).toISOString();
        resetChanged = true;
        changed = true;
      } else if (resetMs > previousMs) {
        quota.resetAt = new Date(resetMs).toISOString();
      }
    }
    if (remaining !== null) {
      const next = Math.max(0, Math.trunc(remaining));
      // With concurrent requests, headers can arrive out of order. Within one
      // quota window the remaining count only goes down, so keep the lowest
      // value; a rolled-over window may legitimately start higher again.
      if (quota.remaining === null || resetChanged || next < quota.remaining) {
        if (next !== quota.remaining) {
          quota.remaining = next;
          changed = true;
        }
      }
    }
    if (changed) quotaDirty = true;
  }

  // -------------------------------------------------------------------------
  // Cache rows (PostgreSQL + in-memory mirror)
  // -------------------------------------------------------------------------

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

  function mirrorStateRow(key, row) {
    const kind = key.split(':')[0];
    if (!['price', 'qty', 'dprice', 'anchor', 'empty'].includes(kind)) return;
    if (kind === 'anchor') {
      if (key !== KEY.anchor) return;
    } else if (!key.startsWith(`${kind}:${namespace}:`)) {
      return;
    }
    const existing = memoryRows.get(key);
    if (!existing || existing.fetchedAt.getTime() < row.fetchedAt.getTime()) {
      memoryRows.set(key, row);
    }
  }

  function isStateRow(stateId, key) {
    return key === KEY.anchor
      || key === KEY.emptyState(stateId)
      || key.startsWith(KEY.pricePrefix(stateId))
      || key.startsWith(KEY.qtyPrefix(stateId));
  }

  function isDistrictStateRow(stateId, key) {
    return key === KEY.anchor || key.startsWith(KEY.dpricePrefix(stateId));
  }

  async function readStateRows(stateId) {
    const map = new Map();
    try {
      const result = await db.query(
        `SELECT cache_key, payload, fetched_at, expires_at
         FROM mandi_price_cache
         WHERE cache_key LIKE $1 OR cache_key LIKE $2 OR cache_key = $3 OR cache_key = $4`,
        [`${KEY.pricePrefix(stateId)}%`, `${KEY.qtyPrefix(stateId)}%`, KEY.anchor, KEY.emptyState(stateId)],
      );
      for (const row of result.rows) {
        map.set(row.cache_key, rowFromDb(row));
      }
    } catch (error) {
      logger?.warn({ event: 'mandi.cache_read_failed', err: error?.message }, 'could not read mandi cache');
    }
    for (const [key, row] of memoryRows) {
      if (!isStateRow(stateId, key)) continue;
      const existing = map.get(key);
      if (!existing || existing.fetchedAt.getTime() < row.fetchedAt.getTime()) map.set(key, row);
    }
    return map;
  }

  async function readDistrictRows(stateId) {
    const map = new Map();
    try {
      const result = await db.query(
        `SELECT cache_key, payload, fetched_at, expires_at
         FROM mandi_price_cache
         WHERE cache_key LIKE $1 OR cache_key = $2`,
        [`${KEY.dpricePrefix(stateId)}%`, KEY.anchor],
      );
      for (const row of result.rows) {
        map.set(row.cache_key, rowFromDb(row));
      }
    } catch (error) {
      logger?.warn({ event: 'mandi.cache_read_failed', err: error?.message }, 'could not read mandi district cache');
    }
    for (const [key, row] of memoryRows) {
      if (!isDistrictStateRow(stateId, key)) continue;
      const existing = map.get(key);
      if (!existing || existing.fetchedAt.getTime() < row.fetchedAt.getTime()) map.set(key, row);
    }
    return map;
  }

  async function getDistrictOverview({ stateId, itemId }) {
    if (!configured) {
      throw new AppError(503, 'MANDI_NOT_CONFIGURED', MESSAGES.notConfigured, { expose: true });
    }
    const state = Number(stateId);
    const item = mandiItemById(itemId);
    if (!Number.isInteger(state) || state <= 0 || !MANDI_STATE_IDS.has(state) || !item) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid state and anaaj.', {
        fields: { state: 'Choose a specific state or union territory.', item: 'Choose a valid anaaj.' },
      });
    }

    await ensureQuotaLoaded();
    const districts = mandiDistrictsForState(state);
    const key = KEY.dprice(state, item.id);
    let cache = await readDistrictRows(state);
    let row = cache.get(key);
    const reference = now();

    if (!isFreshRow(row, reference) && !quotaAllowsCall()) {
      throw toMandiAppError(new MandiUpstreamError('rate_limited', 'CEDA hourly quota is used up'), {
        retryMinutes: retryMinutes(),
      });
    }

    if (!isFreshRow(row, reference)) {
      const end = istDateString(reference);
      const start = addDays(end, -(DISTRICT_WINDOW_DAYS - 1));
      let rows;
      try {
        rows = await fetchPrices(state, item.commodityId, start, end, districts.map((district) => district.id));
      } catch (error) {
        throw toMandiAppError(error, { retryMinutes: retryMinutes() });
      }
      const prices = summarizeDistrictPriceRows(rows, districts.map((district) => district.id));
      const fetchedAt = now();
      await storeRow(
        cache,
        key,
        {
          stateId: state,
          itemId: item.id,
          commodityId: item.commodityId,
          window: { from: start, to: end },
          districts: prices,
          fetchedAt: fetchedAt.toISOString(),
        },
        new Date(fetchedAt.getTime() + ttlMs),
      );
      await persistQuota();
      row = cache.get(key);
    }

    const payload = row?.payload || {};
    const pricesByDistrict = new Map((payload.districts || []).map((price) => [price.districtId, price]));
    const items = districts.map((district) => {
      const price = pricesByDistrict.get(district.id) || null;
      return {
        district: { id: district.id, name: district.name },
        status: price ? 'ok' : 'empty',
        price: price
          ? {
            modal: price.modal,
            min: price.min,
            max: price.max,
            date: price.date,
            markets: price.markets,
          }
          : null,
      };
    });
    const dates = items.map((entry) => entry.price?.date).filter(Boolean).sort();
    return {
      configured: true,
      state: { id: state, name: mandiStateName(state) },
      item: {
        id: item.id,
        commodityId: item.commodityId,
        name: item.name,
        localName: item.localName,
      },
      source: {
        name: 'CEDA Agmarknet',
        priceNote: 'District modal rate per quintal in rupees; multiple markets are combined for the latest date reported by each district.',
      },
      dataAsOf: dates.length ? dates[dates.length - 1] : null,
      fetchedAt: row?.fetchedAt instanceof Date ? row.fetchedAt.toISOString() : row?.fetchedAt || null,
      stale: !isFreshRow(row, reference),
      districts: items,
    };
  }

  async function storeRow(map, key, payload, expiresAt) {
    const row = { payload, expiresAt, fetchedAt: now() };
    map.set(key, row);
    if (key !== KEY.quota) mirrorStateRow(key, row);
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
  }

  // -------------------------------------------------------------------------
  // CEDA Agmarknet client
  // -------------------------------------------------------------------------

  function quotaAllowsCall() {
    const current = currentQuota();
    if (current.remaining === null) return true;
    // Leave room for requests that are already in flight and have not reported
    // their remaining quota yet.
    return current.remaining - inFlightCalls > 0;
  }

  async function callCeda(path, body) {
    if (!configured) throw new MandiUpstreamError('not_configured', 'CEDA_API_KEY is missing');
    if (!quotaAllowsCall()) {
      throw new MandiUpstreamError('rate_limited', 'CEDA hourly quota is already used up', { status: 429 });
    }

    let response;
    inFlightCalls += 1;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new MandiUpstreamError('unavailable', error?.message || 'CEDA request failed');
    } finally {
      inFlightCalls -= 1;
    }

    applyQuotaHeaders(response);

    let payload;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (response.status === 429) {
      currentQuota();
      quota.remaining = 0;
      if (!quota.resetAt) quota.resetAt = new Date(now().getTime() + 5 * 60000).toISOString();
      quotaDirty = true;
      throw new MandiUpstreamError('rate_limited', 'CEDA returned HTTP 429', { status: 429 });
    }
    if (response.status === 401 || response.status === 403) {
      throw new MandiUpstreamError('key_invalid', `CEDA rejected the API key (HTTP ${response.status})`, { status: response.status });
    }
    if (!response.ok) {
      throw new MandiUpstreamError('unavailable', `CEDA returned HTTP ${response.status}`, { status: response.status });
    }
    const rows = extractCedaRows(payload);
    if (rows === null) {
      throw new MandiUpstreamError('unavailable', 'CEDA returned an unexpected response shape', { status: response.status });
    }
    return rows;
  }

  // Verified against the published OpenAPI spec at
  // https://api.ceda.ashoka.edu.in/v1/agmarknet (served from /documentation/):
  // the price and quantity endpoints take snake_case ids and from_date/to_date.
  // Passing district_id[] asks CEDA for district + market rows for those
  // districts in one request.
  function fetchPrices(stateId, commodityId, start, end, districtIds = null) {
    const body = {
      commodity_id: commodityId,
      state_id: stateId,
      from_date: start,
      to_date: end,
    };
    if (Array.isArray(districtIds) && districtIds.length) body.district_id = districtIds;
    return callCeda('/prices', body);
  }

  function fetchQuantities(stateId, commodityId, start, end) {
    return callCeda('/quantities', {
      commodity_id: commodityId,
      state_id: stateId,
      from_date: start,
      to_date: end,
    });
  }

  // -------------------------------------------------------------------------
  // Anchor discovery: find the most recent date the feed actually has data for
  // -------------------------------------------------------------------------

  // The feed cutoff belongs to the CEDA feed as a whole, so the anchor is
  // discovered once from All India wheat (state 0) and shared by every state.
  // All India carries the widest set of markets, so its latest date is never
  // older than a single state's; a state-level probe could otherwise pin the
  // shared anchor to an earlier date and hide newer national rates.
  async function discoverAnchor(probeItem) {
    // Probe newest-to-oldest in one-year windows. The empty windows checked on
    // the way down are contiguous with the first window that has rows, so the
    // newest date in that hit window is the newest date in the whole feed.
    let end = istDateString(now());
    for (let step = 0; step < ANCHOR_MAX_PROBE_STEPS; step += 1) {
      const start = addDays(end, -(ANCHOR_PROBE_WINDOW_DAYS - 1));
      const rows = await fetchPrices(0, probeItem.commodityId, start, end);
      const summary = summarizePriceRows(rows);
      if (summary) return { anchorDate: summary.date, probeSummary: summary };
      end = addDays(end, -ANCHOR_PROBE_WINDOW_DAYS);
    }
    return { anchorDate: null, probeSummary: null };
  }

  // -------------------------------------------------------------------------
  // Refresh one state (always called through single-flight)
  // -------------------------------------------------------------------------

  function quantityCandidates(workingCache, stateId) {
    const reference = now();
    return MANDI_CATALOG.filter((item) => {
      const priceRow = workingCache.get(KEY.price(stateId, item.id));
      const quote = priceRow?.payload;
      if (!quote || quote.status !== 'ok' || !quote.price?.date) return false;
      if (!isFreshRow(priceRow, reference)) return false;
      const qtyRow = workingCache.get(KEY.qty(stateId, item.id));
      if (!qtyRow || !isFreshRow(qtyRow, reference)) return true;
      return qtyRow.payload?.forDate !== quote.price.date;
    });
  }

  function quantityBudget(candidateCount) {
    const current = currentQuota();
    if (current.remaining === null) return candidateCount;
    return Math.max(0, Math.min(candidateCount, current.remaining - QUANTITY_RESERVE));
  }

  async function refreshState(stateId, neededItems, workingCache) {
    const summary = {
      fetched: 0,
      failures: 0,
      rateLimited: false,
      keyInvalid: false,
      unavailable: false,
      quotaExhausted: false,
      quantityFetched: 0,
    };
    const startedAt = now();
    const quoteExpiry = new Date(startedAt.getTime() + ttlMs);

    try {
      if (neededItems.length) {
        const storeEmptyQuotes = async () => {
          // The feed has no rows for this state in the probed period. Remember
          // that briefly so every crop renders a calm "no trade data" card
          // instead of burning quota on empty queries.
          for (const item of neededItems) {
            const existing = workingCache.get(KEY.price(stateId, item.id));
            if (isFreshRow(existing, startedAt)) continue;
            await storeRow(
              workingCache,
              KEY.price(stateId, item.id),
              {
                stateId,
                itemId: item.id,
                commodityId: item.commodityId,
                status: 'empty',
                price: null,
                fetchedAt: startedAt.toISOString(),
              },
              quoteExpiry,
            );
          }
        };

        const emptyMarker = workingCache.get(KEY.emptyState(stateId));
        if (isFreshRow(emptyMarker, startedAt)) {
          await storeEmptyQuotes();
          return summary;
        }

        let anchorRow = workingCache.get(KEY.anchor);
        if (!isFreshRow(anchorRow, startedAt)) anchorRow = null;
        let anchorDate = anchorRow?.payload?.anchorDate || null;

        if (!anchorRow) {
          const probeItem = MANDI_CATALOG.find((item) => item.id === 'wheat') || MANDI_CATALOG[0];
          let discovery;
          try {
            // Two states loading at once share one probe sequence instead of
            // spending quota on duplicate All India queries.
            if (!anchorProbe) {
              anchorProbe = discoverAnchor(probeItem).finally(() => {
                anchorProbe = null;
              });
            }
            discovery = await anchorProbe;
          } catch (error) {
            if (error instanceof MandiUpstreamError) {
              if (error.kind === 'rate_limited') {
                summary.rateLimited = true;
                summary.quotaExhausted = true;
              } else if (error.kind === 'key_invalid') {
                summary.keyInvalid = true;
              } else {
                summary.unavailable = true;
              }
            } else {
              summary.unavailable = true;
            }
            logger?.warn(
              { event: 'mandi.anchor_failed', stateId, kind: error?.kind || 'error', err: error?.message },
              'mandi anchor discovery failed',
            );
            return summary;
          }

          anchorDate = discovery.anchorDate;
          if (anchorDate) {
            await storeRow(
              workingCache,
              KEY.anchor,
              {
                anchorDate,
                probeStateId: 0,
                probeCommodityId: probeItem.commodityId,
                discoveredAt: startedAt.toISOString(),
              },
              new Date(startedAt.getTime() + ttlMs + ANCHOR_GRACE_MS),
            );
            if (discovery.probeSummary) {
              // The probe row is All India (state 0) wheat, so it is saved
              // under state 0 whatever state the user asked for.
              await storeRow(
                workingCache,
                KEY.price(0, probeItem.id),
                {
                  stateId: 0,
                  itemId: probeItem.id,
                  commodityId: probeItem.commodityId,
                  status: 'ok',
                  price: discovery.probeSummary,
                  fetchedAt: startedAt.toISOString(),
                },
                quoteExpiry,
              );
              summary.fetched += 1;
            }
          } else {
            await storeRow(
              workingCache,
              KEY.emptyState(stateId),
              { stateId, discoveredAt: startedAt.toISOString() },
              new Date(startedAt.getTime() + ANCHOR_EMPTY_TTL_MS),
            );
          }
        }

        if (!anchorDate) {
          await storeEmptyQuotes();
          return summary;
        }

        const windowStart = addDays(anchorDate, -(ITEM_WINDOW_DAYS - 1));
        const pendingItems = [];
        for (const item of neededItems) {
          if (isFreshRow(workingCache.get(KEY.price(stateId, item.id)), now())) continue;
          pendingItems.push(item);
        }
        let cursor = 0;
        let stop = false;
        const priceWorker = async () => {
          while (!stop) {
            const item = pendingItems[cursor];
            cursor += 1;
            if (!item) return;
          try {
              const districtIds = stateId === 0
                ? null
                : mandiDistrictsForState(stateId).map((district) => district.id);
              const rows = await fetchPrices(stateId, item.commodityId, windowStart, anchorDate, districtIds);
              const priceSummary = summarizePriceRows(rows);
              const fetchedAt = now();
              await storeRow(
                workingCache,
                KEY.price(stateId, item.id),
                {
                  stateId,
                  itemId: item.id,
                  commodityId: item.commodityId,
                  status: priceSummary ? 'ok' : 'empty',
                  price: priceSummary,
                  fetchedAt: fetchedAt.toISOString(),
                },
                new Date(fetchedAt.getTime() + ttlMs),
              );
              if (stateId !== 0) {
                const districtPrices = summarizeDistrictPriceRows(rows, districtIds);
                await storeRow(
                  workingCache,
                  KEY.dprice(stateId, item.id),
                  {
                    stateId,
                    itemId: item.id,
                    commodityId: item.commodityId,
                    status: districtPrices.length ? 'ok' : 'empty',
                    districts: districtPrices,
                    fetchedAt: fetchedAt.toISOString(),
                  },
                  new Date(fetchedAt.getTime() + ttlMs),
                );
              }
              summary.fetched += 1;
            } catch (error) {
              if (error instanceof MandiUpstreamError && error.kind === 'rate_limited') {
                summary.rateLimited = true;
                summary.quotaExhausted = true;
                stop = true;
                return;
              }
              if (error instanceof MandiUpstreamError && error.kind === 'key_invalid') {
                summary.keyInvalid = true;
                stop = true;
                return;
              }
              summary.failures += 1;
              logger?.warn(
                { event: 'mandi.item_failed', stateId, itemId: item.id, err: error?.message },
                'mandi item refresh failed',
              );
              if (summary.failures >= MAX_CONSECUTIVE_FAILURES) {
                summary.unavailable = true;
                stop = true;
              }
            }
          }
        };
        if (pendingItems.length) {
          const workerCount = Math.min(ITEM_CONCURRENCY, pendingItems.length);
          await Promise.all(Array.from({ length: workerCount }, () => priceWorker()));
        }
      }

      // Arrival quantities are optional and fetched only with leftover quota.
      if (!summary.keyInvalid && !summary.rateLimited) {
        const candidates = quantityCandidates(workingCache, stateId);
        if (candidates.length) {
          const budget = quantityBudget(candidates.length);
          const queue = candidates.slice(0, budget);
          let qtyCursor = 0;
          let stopQty = false;
          const quantityWorker = async () => {
            while (!stopQty) {
              const item = queue[qtyCursor];
              qtyCursor += 1;
              if (!item) return;
              const quote = workingCache.get(KEY.price(stateId, item.id))?.payload;
              if (!quote?.price?.date) continue;
              try {
                const start = addDays(quote.price.date, -(QUANTITY_WINDOW_DAYS - 1));
                const rows = await fetchQuantities(stateId, item.commodityId, start, quote.price.date);
                const arrival = summarizeQuantityRows(rows);
                const fetchedAt = now();
                await storeRow(
                  workingCache,
                  KEY.qty(stateId, item.id),
                  {
                    stateId,
                    itemId: item.id,
                    commodityId: item.commodityId,
                    forDate: quote.price.date,
                    date: arrival?.date || null,
                    tonnes: arrival ? arrival.tonnes : null,
                    fetchedAt: fetchedAt.toISOString(),
                  },
                  new Date(fetchedAt.getTime() + ttlMs),
                );
                summary.quantityFetched += 1;
              } catch (error) {
                if (error instanceof MandiUpstreamError && error.kind === 'rate_limited') {
                  summary.rateLimited = true;
                  summary.quotaExhausted = true;
                  stopQty = true;
                  return;
                }
                if (error instanceof MandiUpstreamError && error.kind === 'key_invalid') {
                  summary.keyInvalid = true;
                  stopQty = true;
                  return;
                }
                logger?.warn(
                  { event: 'mandi.quantity_failed', stateId, itemId: item.id, err: error?.message },
                  'mandi arrival quantity refresh failed',
                );
                stopQty = true;
                return;
              }
            }
          };
          if (queue.length) {
            const workerCount = Math.min(QUANTITY_CONCURRENCY, queue.length);
            await Promise.all(Array.from({ length: workerCount }, () => quantityWorker()));
          }
        }
      }
    } finally {
      await persistQuota();
    }

    if (summary.keyInvalid || summary.rateLimited || summary.unavailable) {
      logger?.info(
        {
          event: 'mandi.refresh_incomplete',
          stateId,
          fetched: summary.fetched,
          failures: summary.failures,
          rateLimited: summary.rateLimited,
          keyInvalid: summary.keyInvalid,
          unavailable: summary.unavailable,
        },
        'mandi refresh stopped early',
      );
    }
    return summary;
  }

  function refreshKey(stateId) {
    return `refresh:${namespace}:${stateId}`;
  }

  // Start (or join) the single background refresh for a state. The returned
  // promise never rejects: a crash is recorded as an unavailable outcome so a
  // polling client always gets a definite end state.
  function startRefresh(stateId, neededItems) {
    const key = refreshKey(stateId);
    const existing = inflight.get(key);
    if (existing) return existing;
    const task = Promise.resolve()
      .then(async () => {
        let summary;
        try {
          const working = await readStateRows(stateId);
          summary = await refreshState(stateId, neededItems, working);
        } catch (error) {
          logger?.warn(
            { event: 'mandi.refresh_failed', stateId, err: error?.message },
            'mandi refresh failed unexpectedly',
          );
          summary = {
            fetched: 0,
            failures: 1,
            rateLimited: false,
            keyInvalid: false,
            unavailable: true,
            quotaExhausted: false,
            quantityFetched: 0,
          };
        }
        lastRefresh.set(stateId, { at: now().getTime(), summary });
        return summary;
      })
      .finally(() => {
        if (inflight.get(key) === task) inflight.delete(key);
      });
    inflight.set(key, task);
    return task;
  }

  // After an incomplete refresh (quota used up, key rejected, upstream errors)
  // do not hammer CEDA again on every poll; wait out a short cooldown.
  function refreshCooling(stateId) {
    const last = lastRefresh.get(stateId);
    if (!last) return false;
    if (now().getTime() - last.at >= REFRESH_RETRY_COOLDOWN_MS) return false;
    const summary = last.summary || {};
    return Boolean(
      summary.keyInvalid
      || summary.rateLimited
      || summary.quotaExhausted
      || summary.unavailable
      || summary.failures > 0,
    );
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

  function buildItem(item, priceRow, qtyRow, reference) {
    const quote = priceRow?.payload || null;
    const fresh = isFreshRow(priceRow, reference);
    let status = 'unavailable';
    let stale = false;
    let price = null;

    if (quote?.status === 'ok' && quote.price?.date) {
      status = 'ok';
      stale = !fresh;
      price = {
        modal: quote.price.modal,
        min: quote.price.min,
        max: quote.price.max,
        date: quote.price.date,
      };
    } else if (quote?.status === 'empty') {
      status = 'empty';
      stale = !fresh;
    }

    let arrival = null;
    const qty = qtyRow?.payload;
    if (status === 'ok' && qty && qty.date && cleanNumber(qty.tonnes) !== null) {
      arrival = { tonnes: qty.tonnes, date: qty.date };
    }

    return {
      id: item.id,
      commodityId: item.commodityId,
      name: item.name,
      localName: item.localName,
      category: item.category,
      image: item.image,
      imageAlt: item.imageAlt,
      credit: item.credit,
      status,
      stale,
      price,
      arrival,
    };
  }

  function overviewShell(state) {
    return {
      configured: true,
      state: { id: state, name: mandiStateName(state) },
      source: { name: 'CEDA Agmarknet', priceNote: 'Modal (most common) rate per quintal in rupees.' },
      categories: MANDI_CATEGORIES,
    };
  }

  async function getOverview({ stateId = 0 } = {}) {
    if (!configured) throw new AppError(503, 'MANDI_NOT_CONFIGURED', MESSAGES.notConfigured, { expose: true });
    const state = Number(stateId);
    if (!Number.isInteger(state) || !MANDI_STATE_IDS.has(state)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid state.', {
        fields: { state: 'Choose a valid state.' },
      });
    }

    await ensureQuotaLoaded();

    let cache = await readStateRows(state);
    let reference = now();
    const key = refreshKey(state);
    const staleQuotes = MANDI_CATALOG.filter(
      (item) => !isFreshRow(cache.get(KEY.price(state, item.id)), reference),
    );

    let job = null;
    if (staleQuotes.length) {
      if (inflight.has(key)) {
        job = startRefresh(state, staleQuotes);
      } else if (!refreshCooling(state)) {
        job = startRefresh(state, staleQuotes);
      }
    } else if (quotaBudgetForQuantities()) {
      const candidates = quantityCandidates(cache, state);
      if (candidates.length && quantityBudget(candidates.length) > 0 && !refreshCooling(state)) {
        job = startRefresh(state, []);
      }
    }
    if (!job && inflight.has(key)) job = inflight.get(key);

    let outcome = null;
    if (job) {
      // Wait briefly for fast (cached/fixture) refreshes so the common case is
      // one request; slow CEDA refreshes continue in the background and the
      // page polls for progressive results.
      outcome = await waitForRefresh(job);
      if (outcome) {
        cache = await readStateRows(state);
        reference = now();
      } else if (!inflight.has(key)) {
        // The job finished right as the short wait expired. Re-read the cache
        // and pick up its outcome instead of reporting stale rows as final.
        cache = await readStateRows(state);
        reference = now();
        const last = lastRefresh.get(state);
        if (last && now().getTime() - last.at < 5000) outcome = last.summary;
      }
    } else if (staleQuotes.length) {
      outcome = lastRefresh.get(state)?.summary || null;
    }

    const refreshing = inflight.has(key);
    const items = MANDI_CATALOG.map((item) => buildItem(
      item,
      cache.get(KEY.price(state, item.id)),
      cache.get(KEY.qty(state, item.id)),
      reference,
    ));
    const shell = overviewShell(state);
    const available = items.filter((item) => item.status !== 'unavailable');

    if (!available.length) {
      if (refreshing) {
        return {
          ...shell,
          dataAsOf: null,
          fetchedAt: null,
          stale: false,
          partial: true,
          refreshing: true,
          notice: `Fetching the latest mandi rates for ${shell.state.name} from CEDA Agmarknet. Cards fill in as each anaaj arrives.`,
          items,
        };
      }
      if (outcome?.keyInvalid) throw new AppError(503, 'MANDI_KEY_INVALID', MESSAGES.keyInvalid, { expose: true });
      if (outcome?.rateLimited || outcome?.quotaExhausted || quotaExhausted()) {
        throw toMandiAppError(new MandiUpstreamError('rate_limited', 'CEDA hourly quota is used up'), { retryMinutes: retryMinutes() });
      }
      throw new AppError(503, 'MANDI_UNAVAILABLE', MESSAGES.unavailable, { expose: true });
    }

    let dataAsOf = null;
    let fetchedAt = null;
    for (const item of items) {
      if (item.price?.date && (!dataAsOf || item.price.date > dataAsOf)) dataAsOf = item.price.date;
    }
    for (const [cacheKey, row] of cache) {
      if (!cacheKey.startsWith(KEY.pricePrefix(state)) && !cacheKey.startsWith(KEY.qtyPrefix(state))) continue;
      const fetched = row.fetchedAt instanceof Date ? row.fetchedAt : new Date(row.fetchedAt);
      if (!Number.isFinite(fetched.getTime())) continue;
      if (!fetchedAt || fetched.getTime() > fetchedAt.getTime()) fetchedAt = fetched;
    }

    const anyOkStale = items.some((item) => item.status === 'ok' && item.stale);
    const anyUnavailable = items.some((item) => item.status === 'unavailable');
    const quotaSpent = Boolean(outcome?.rateLimited || outcome?.quotaExhausted) || quotaExhausted();
    let notice = null;
    if (outcome?.keyInvalid && anyOkStale) {
      notice = 'Showing the last saved prices for this state. CEDA Agmarknet rejected the server API key, so live rates cannot refresh until CEDA_API_KEY is updated.';
    } else if (refreshing && anyUnavailable) {
      notice = 'Fetching fresh rates from CEDA Agmarknet. Cards that have not arrived yet will fill in shortly.';
    } else if ((anyUnavailable || anyOkStale) && quotaSpent) {
      const wait = retryMinutes();
      const when = wait ? `in about ${wait} minute${wait === 1 ? '' : 's'}` : 'a little later';
      notice = anyUnavailable
        ? `CEDA Agmarknet's hourly quota is used up, so some anaaj could not be refreshed yet. Saved prices are shown where available; refresh again ${when}.`
        : `Showing the last saved prices for this state. The live feed refreshes after its hourly quota resets${wait ? ` (${when})` : ''}.`;
    } else if (anyUnavailable) {
      notice = 'Some anaaj could not be refreshed right now. Saved prices are shown where available; reload in a minute to retry the rest.';
    } else if (anyOkStale) {
      notice = (outcome?.unavailable || outcome?.failures > 0)
        ? 'Showing the last saved prices for this state. The live CEDA feed could not be reached just now; saved rates remain available.'
        : 'Showing the last saved prices for this state. The live feed refreshes once its hourly quota resets.';
    }

    return {
      ...shell,
      dataAsOf,
      fetchedAt: fetchedAt ? fetchedAt.toISOString() : null,
      stale: anyOkStale,
      partial: anyUnavailable,
      refreshing,
      notice,
      items,
    };
  }

  function quotaBudgetForQuantities() {
    const current = currentQuota();
    if (current.remaining === null) return true;
    return current.remaining > QUANTITY_RESERVE;
  }

  return {
    configured,
    provider: 'ceda-agmarknet',
    getOverview,
    getDistrictOverview,
    getQuotaState: () => ({ ...currentQuota(), retryMinutes: retryMinutes() }),
  };
}
