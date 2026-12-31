import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/errors.js';
import {
  createMandiService,
  extractCedaRows,
  normalizePriceRows,
  normalizeQuantityRows,
  summarizePriceRows,
  summarizeQuantityRows,
  toMandiAppError,
} from '../src/services/mandi.js';
import { MANDI_CATALOG } from '../src/services/mandiCatalog.js';
import {
  TEST_PASSWORD,
  cleanupTestUsers,
  createClient,
  createHarness,
  uniquePrefix,
} from './helpers.js';

// Fixed clock: 11:30 IST on 30 Dec 2026, matching a feed cutoff of 30 Oct 2025
// (a little over a year earlier, so anchor discovery needs two probe windows).
const FIXED_NOW = new Date('2026-12-30T06:00:00.000Z');
const DEFAULT_ANCHOR = '2025-10-30';
const API_KEY = 'test-ceda-key-1234567890';

const SILENT_LOGGER = { info() {}, warn() {}, error() {}, debug() {} };

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

function addDaysStr(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function jsonResponse(payload, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function cedaEnvelope(data, message = 'success') {
  return { output: { type: 'table', message, data } };
}

function priceValues(commodityId, stateId) {
  const base = 1000 + commodityId * 100 + stateId * 10;
  return { min: base, max: base + 400, modal: base + 200 };
}

function quantityValue(commodityId, stateId) {
  return 100 + commodityId * 5 + stateId * 2;
}

function createFakeCeda(options = {}) {
  const state = {
    anchorDate: options.anchorDate ?? DEFAULT_ANCHOR,
    remaining: options.remaining ?? 40,
    limit: options.limit ?? 40,
    resetSeconds: options.resetSeconds ?? 3600,
    emptyCommodities: new Set(options.emptyCommodities ?? []),
    emptyStates: new Set(options.emptyStates ?? []),
    mode: options.mode ?? 'ok',
    failFor: options.failFor ?? null,
  };
  const calls = [];

  const quotaHeaders = () => ({
    'ratelimit-limit': String(state.limit),
    'ratelimit-remaining': String(Math.max(0, state.remaining)),
    'ratelimit-reset': String(state.resetSeconds),
  });
  state.headers = quotaHeaders;
  state.fail = (status = 500, payload = { message: 'temporary failure' }) => jsonResponse(payload, {
    status,
    headers: quotaHeaders(),
  });

  function rowsFor(path, commodityId, stateId, fromDate, toDate) {
    if (state.emptyCommodities.has(commodityId) || state.emptyStates.has(stateId)) return [];
    const latest = toDate < state.anchorDate ? toDate : state.anchorDate;
    if (latest < fromDate) return [];
    const dates = [latest];
    const previous = addDaysStr(latest, -1);
    if (previous >= fromDate) dates.push(previous);
    return dates.map((date, index) => {
      if (path === 'quantities') {
        return {
          date: `${date}T00:00:00.000Z`,
          commodity_id: commodityId,
          census_state_id: stateId,
          quantity: quantityValue(commodityId, stateId) + index * 50,
        };
      }
      const values = priceValues(commodityId, stateId);
      return {
        date: `${date}T00:00:00.000Z`,
        commodity_id: commodityId,
        census_state_id: stateId,
        min_price: values.min - index * 10,
        max_price: values.max - index * 10,
        modal_price: values.modal - index * 10,
      };
    });
  }

  async function fetchImpl(url, init = {}) {
    const body = JSON.parse(init.body);
    const pathname = new URL(url).pathname;
    const path = pathname.endsWith('/prices') ? 'prices' : pathname.endsWith('/quantities') ? 'quantities' : 'unknown';
    const call = {
      index: calls.length,
      url: String(url),
      path,
      method: init.method,
      authorization: init.headers?.Authorization,
      body,
    };
    calls.push(call);
    if (state.failFor) {
      const custom = await state.failFor(call, state);
      if (custom) return custom;
    }
    if (state.mode === 'down') throw new Error('CEDA unreachable');
    if (state.mode === 'serverError') return jsonResponse({ message: 'upstream error' }, { status: 500, headers: quotaHeaders() });
    if (state.mode === 'unexpected') return jsonResponse({ nope: true }, { headers: quotaHeaders() });
    if (state.mode === 'keyInvalid') return jsonResponse({ message: 'invalid key' }, { status: 401, headers: quotaHeaders() });
    if (state.mode === 'rateLimited') {
      state.remaining = 0;
      return jsonResponse({ message: 'rate limit' }, { status: 429, headers: quotaHeaders() });
    }
    if (state.remaining <= 0) {
      return jsonResponse({ message: 'rate limit' }, { status: 429, headers: quotaHeaders() });
    }
    state.remaining -= 1;
    const {
      commodity_id: commodityId,
      state_id: stateId,
      from_date: fromDate,
      to_date: toDate,
    } = body;
    const rows = rowsFor(path, commodityId, stateId, fromDate, toDate);
    return jsonResponse(cedaEnvelope(rows, rows.length ? 'success' : 'No data exists'), { headers: quotaHeaders() });
  }

  return { state, calls, fetch: fetchImpl };
}

// In-memory stand-in for the mandi_price_cache table. Timestamps follow the
// test clock so fetched_at comparisons match the service's view of time.
function createFakeMandiDb(clock = { now: FIXED_NOW }) {
  const rows = new Map();
  const queries = [];
  const db = {
    rows,
    queries,
    failReads: false,
    failWrites: false,
    async query(sql, params = []) {
      queries.push({ sql, params });
      const compact = sql.replace(/\s+/g, ' ').trim();
      if (db.failReads && compact.startsWith('SELECT')) throw new Error('database read failed');
      if (compact.startsWith('SELECT payload FROM mandi_price_cache WHERE cache_key = $1')) {
        const row = rows.get(params[0]);
        return { rows: row ? [{ payload: JSON.parse(JSON.stringify(row.payload)) }] : [] };
      }
      if (compact.startsWith('INSERT INTO mandi_price_cache')) {
        if (db.failWrites) throw new Error('database write failed');
        const expiresAt = params[2] instanceof Date ? params[2] : new Date(params[2]);
        rows.set(params[0], {
          cache_key: params[0],
          payload: JSON.parse(params[1]),
          fetched_at: new Date(clock.now.getTime()),
          expires_at: expiresAt,
        });
        return { rows: [] };
      }
      if (compact.startsWith('SELECT cache_key, payload, fetched_at, expires_at FROM mandi_price_cache')) {
        const [pricePattern, qtyPattern, keyA, keyB] = params;
        const prefixes = [pricePattern.replace(/%$/, ''), qtyPattern.replace(/%$/, '')];
        const out = [];
        for (const row of rows.values()) {
          const key = row.cache_key;
          if (prefixes.some((prefix) => key.startsWith(prefix)) || key === keyA || key === keyB) {
            out.push({
              cache_key: key,
              payload: JSON.parse(JSON.stringify(row.payload)),
              fetched_at: row.fetched_at,
              expires_at: row.expires_at,
            });
          }
        }
        return { rows: out };
      }
      throw new Error(`Unexpected SQL in fake mandi db: ${compact}`);
    },
  };
  return db;
}

function mandiConfig(overrides = {}) {
  return {
    mandi: {
      apiKey: API_KEY,
      baseUrl: 'https://api.ceda.example/v1/agmarknet',
      timeoutMs: 5000,
      cacheTtlMinutes: 360,
      cacheNamespace: 'test',
      ...overrides,
    },
  };
}

function createService({ db, ceda, config = mandiConfig(), clock = { now: FIXED_NOW }, refreshWaitMs = 2000 }) {
  return createMandiService({
    config,
    db,
    logger: SILENT_LOGGER,
    fetchImpl: ceda.fetch,
    now: () => new Date(clock.now.getTime()),
    refreshWaitMs,
  });
}

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(condition, message = 'condition') {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (condition()) return;
    await tick(5);
  }
  throw new Error(`Timed out waiting for ${message}`);
}

function priceCalls(ceda, stateId) {
  return ceda.calls.filter((call) => call.path === 'prices' && call.body.state_id === stateId);
}

function quantityCalls(ceda, stateId) {
  return ceda.calls.filter((call) => call.path === 'quantities' && call.body.state_id === stateId);
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

describe('mandi service helpers', () => {
  test('extracts rows from the CEDA envelope and tolerant variants', () => {
    assert.deepEqual(extractCedaRows({ output: { type: 'table', message: 'success', data: [{ a: 1 }] } }), [{ a: 1 }]);
    assert.deepEqual(extractCedaRows([1, 2]), [1, 2]);
    assert.deepEqual(extractCedaRows({ data: [] }), []);
    assert.deepEqual(extractCedaRows({ output: { message: 'No data exists', data: [] } }), []);
    assert.equal(extractCedaRows({ nope: true }), null);
    assert.equal(extractCedaRows(null), null);
  });

  test('normalizes and summarises Agmarknet price rows', () => {
    const rows = [
      { date: '2025-10-29T00:00:00.000Z', min_price: 2000, max_price: 2200, modal_price: 2100 },
      { date: '2025-10-30T00:00:00.000Z', min_price: 2050, max_price: 2250, modal_price: 2150.12 },
      { date: '2025-10-30T00:00:00.000Z', min_price: 2200, max_price: 2100, modal_price: 2200 },
      { date: '', min_price: 1, max_price: 2, modal_price: 3 },
      { date: '2025-10-30', min_price: 1, max_price: 2, modal_price: 0 },
      { date: '2025-10-30', min_price: 1, max_price: 2 },
      null,
    ];
    const normalized = normalizePriceRows(rows);
    assert.equal(normalized.length, 3);
    assert.deepEqual(normalized[1], { date: '2025-10-30', modal: 2150.12, min: 2050, max: 2250 });
    // Swapped min/max are repaired.
    assert.deepEqual(normalized[2], { date: '2025-10-30', modal: 2200, min: 2100, max: 2200 });

    const summary = summarizePriceRows(rows);
    assert.equal(summary.date, '2025-10-30');
    assert.equal(summary.modal, 2175.06);
    assert.equal(summary.min, 2050);
    assert.equal(summary.max, 2250);
    assert.equal(summarizePriceRows([]), null);
    assert.equal(summarizePriceRows(undefined), null);

    const missingBounds = summarizePriceRows([{ date: '2025-10-30', modal_price: '1800' }]);
    assert.equal(missingBounds.modal, 1800);
    assert.equal(missingBounds.min, null);
    assert.equal(missingBounds.max, null);
  });

  test('normalizes and summarises quantity rows in tonnes', () => {
    const rows = [
      { date: '2025-10-29', quantity: 900 },
      { date: '2025-10-30T00:00:00.000Z', quantity: 120.5 },
      { date: '2025-10-30T00:00:00.000Z', quantity: '79.5' },
      { date: '2025-10-30', quantity: -5 },
      { date: '2025-10-30', quantity: null },
      { quantity: 50 },
    ];
    assert.equal(normalizeQuantityRows(rows).length, 3);
    assert.deepEqual(summarizeQuantityRows(rows), { date: '2025-10-30', tonnes: 200 });
    assert.equal(summarizeQuantityRows([]), null);
  });

  test('maps internal errors to safe API errors without leaking details', () => {
    const unavailable = toMandiAppError(new Error('socket hang up at 10.0.0.1'));
    assert.ok(unavailable instanceof AppError);
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.code, 'MANDI_UNAVAILABLE');
    assert.equal(unavailable.message.includes('10.0.0.1'), false);

    const existing = new AppError(400, 'VALIDATION_ERROR', 'Choose a valid state.');
    assert.equal(toMandiAppError(existing), existing);
  });
});

// ---------------------------------------------------------------------------
// Service against a fake CEDA feed and in-memory cache table
// ---------------------------------------------------------------------------

describe('mandi service (CEDA Agmarknet cache)', () => {
  test('validates configuration and the state id', async () => {
    const unconfiguredCeda = createFakeCeda();
    const unconfigured = createService({
      db: createFakeMandiDb(),
      ceda: unconfiguredCeda,
      config: mandiConfig({ apiKey: '' }),
    });
    assert.equal(unconfigured.configured, false);
    await assert.rejects(
      unconfigured.getOverview({ stateId: 3 }),
      (error) => error instanceof AppError && error.status === 503 && error.code === 'MANDI_NOT_CONFIGURED',
    );
    assert.equal(unconfiguredCeda.calls.length, 0);

    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const service = createService({ db, ceda });
    assert.equal(service.configured, true);
    for (const badState of [37, -1, 1.5, 'abc', Number.NaN, Number.POSITIVE_INFINITY, {}]) {
      await assert.rejects(
        service.getOverview({ stateId: badState }),
        (error) => error instanceof AppError && error.status === 400 && error.code === 'VALIDATION_ERROR',
        `state ${String(badState)} should be rejected`,
      );
    }
    assert.equal(ceda.calls.length, 0);
    assert.equal(db.rows.size, 0);

    // Omitting the state defaults to All India.
    const defaulted = await service.getOverview({});
    assert.deepEqual(defaulted.state, { id: 0, name: 'All India' });
  });

  test('probes the feed anchor from All India, then fetches every item for the requested state', async () => {
    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const service = createService({ db, ceda });

    const overview = await service.getOverview({ stateId: 3 });

    assert.equal(overview.configured, true);
    assert.deepEqual(overview.state, { id: 3, name: 'Punjab' });
    assert.equal(overview.source.name, 'CEDA Agmarknet');
    assert.equal(overview.dataAsOf, DEFAULT_ANCHOR);
    assert.equal(overview.stale, false);
    assert.equal(overview.partial, false);
    assert.equal(overview.refreshing, false);
    assert.equal(overview.notice, null);
    assert.equal(overview.categories.length, 3);
    assert.equal(overview.items.length, 18);

    // Two All India wheat probes found the cutoff; wheat was proportionally
    // probed into state 0, then 18 state-level price queries ran.
    assert.equal(ceda.calls.length, 20);
    assert.equal(ceda.calls[0].method, 'POST');
    assert.equal(ceda.calls[0].authorization, `Bearer ${API_KEY}`);
    assert.deepEqual(ceda.calls[0].body, {
      commodity_id: 1,
      state_id: 0,
      from_date: '2025-12-31',
      to_date: '2026-12-30',
    });
    assert.deepEqual(ceda.calls[1].body, {
      commodity_id: 1,
      state_id: 0,
      from_date: '2024-12-31',
      to_date: '2025-12-30',
    });
    assert.ok(ceda.calls.every((call) => call.path === 'prices'));
    assert.ok(ceda.calls.every((call) => call.authorization === `Bearer ${API_KEY}`));

    const itemCalls = priceCalls(ceda, 3);
    assert.equal(itemCalls.length, 18);
    assert.ok(itemCalls.every((call) => call.body.from_date === '2025-10-01' && call.body.to_date === DEFAULT_ANCHOR));
    assert.deepEqual(
      itemCalls.map((call) => call.body.commodity_id).sort((a, b) => a - b),
      MANDI_CATALOG.map((item) => item.commodityId).sort((a, b) => a - b),
    );

    for (const item of overview.items) {
      const catalogItem = MANDI_CATALOG.find((entry) => entry.id === item.id);
      assert.ok(catalogItem, `unknown item ${item.id}`);
      assert.equal(item.commodityId, catalogItem.commodityId);
      assert.equal(item.name, catalogItem.name);
      assert.equal(item.localName, catalogItem.localName);
      assert.equal(item.category, catalogItem.category);
      assert.equal(item.image, catalogItem.image);
      assert.match(item.image, /^\/grains\/[a-z]+\.webp$/);
      assert.equal(item.status, 'ok');
      assert.equal(item.stale, false);
      assert.equal(item.arrival, null);
      const expected = priceValues(catalogItem.commodityId, 3);
      assert.deepEqual(item.price, {
        modal: expected.modal,
        min: expected.min,
        max: expected.max,
        date: DEFAULT_ANCHOR,
      });
    }

    // Every row was persisted, including the probe summary under state 0.
    assert.equal(db.rows.get('anchor:test').payload.anchorDate, DEFAULT_ANCHOR);
    assert.equal(db.rows.get('anchor:test').payload.probeStateId, 0);
    assert.equal(db.rows.get('anchor:test').payload.probeCommodityId, 1);
    assert.equal(db.rows.get('price:test:0:wheat').payload.price.modal, priceValues(1, 0).modal);
    for (const item of MANDI_CATALOG) {
      const stored = db.rows.get(`price:test:3:${item.id}`);
      assert.ok(stored, `missing cached row for ${item.id}`);
      assert.equal(stored.payload.status, 'ok');
      assert.equal(stored.expires_at.getTime(), FIXED_NOW.getTime() + 360 * 60000);
    }
    const quotaRow = db.rows.get('quota:test');
    assert.equal(quotaRow.payload.remaining, 20);
    assert.equal(quotaRow.payload.limit, 40);
    assert.equal(quotaRow.payload.resetAt, new Date(FIXED_NOW.getTime() + 3600 * 1000).toISOString());

    // Same-state reload is served entirely from cache: no CEDA call and no
    // arrival query because only 20 calls remain (reserve is 20).
    const again = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 20);
    assert.deepEqual(again.items, overview.items);
    assert.equal(again.stale, false);
    assert.equal(again.notice, null);

    // All India reuses the cached anchor and the probed wheat row: 17 calls.
    const allIndia = await service.getOverview({ stateId: 0 });
    assert.equal(ceda.calls.length, 37);
    assert.deepEqual(allIndia.state, { id: 0, name: 'All India' });
    assert.equal(allIndia.items.length, 18);
    assert.ok(allIndia.items.every((item) => item.status === 'ok'));
    const wheat = allIndia.items.find((item) => item.id === 'wheat');
    assert.deepEqual(wheat.price, {
      modal: priceValues(1, 0).modal,
      min: priceValues(1, 0).min,
      max: priceValues(1, 0).max,
      date: DEFAULT_ANCHOR,
    });
    const allIndiaCalls = ceda.calls.slice(20);
    assert.equal(allIndiaCalls.length, 17);
    assert.ok(allIndiaCalls.every((call) => call.path === 'prices' && call.body.state_id === 0));
    assert.equal(allIndiaCalls.some((call) => call.body.commodity_id === 1), false);
    assert.equal(db.rows.get('quota:test').payload.remaining, 3);
    assert.equal(service.getQuotaState().remaining, 3);
  });

  test('fills arrival quantities from leftover quota after the hourly window resets', async () => {
    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const clock = { now: FIXED_NOW };
    const service = createService({ db, ceda, clock });

    const first = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 20);
    assert.ok(first.items.every((item) => item.status === 'ok' && item.arrival === null));
    assert.equal(service.getQuotaState().remaining, 20);

    // One hour and one second later the prices are still fresh but the CEDA
    // window has rolled over.
    clock.now = new Date(FIXED_NOW.getTime() + 3601 * 1000);
    assert.equal(service.getQuotaState().remaining, 40);
    assert.equal(service.getQuotaState().resetAt, null);
    assert.equal(service.getQuotaState().retryMinutes, null);

    const second = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 38);
    assert.equal(priceCalls(ceda, 3).length, 18);
    const qtyCalls = quantityCalls(ceda, 3);
    assert.equal(qtyCalls.length, 18);
    assert.ok(qtyCalls.every((call) => call.body.from_date === '2025-10-24' && call.body.to_date === DEFAULT_ANCHOR));
    assert.deepEqual(
      qtyCalls.map((call) => call.body.commodity_id).sort((a, b) => a - b),
      MANDI_CATALOG.map((item) => item.commodityId).sort((a, b) => a - b),
    );

    for (const item of second.items) {
      assert.deepEqual(item.arrival, {
        tonnes: quantityValue(item.commodityId, 3),
        date: DEFAULT_ANCHOR,
      });
      const stored = db.rows.get(`qty:test:3:${item.id}`);
      assert.equal(stored.payload.forDate, DEFAULT_ANCHOR);
      assert.equal(stored.payload.tonnes, quantityValue(item.commodityId, 3));
    }
    assert.equal(second.dataAsOf, DEFAULT_ANCHOR);
    assert.equal(second.stale, false);
    assert.equal(second.notice, null);
    assert.equal(service.getQuotaState().remaining, 2);
    assert.equal(db.rows.get('quota:test').payload.remaining, 2);

    const third = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 38);
    assert.deepEqual(third.items, second.items);
  });

  test('keeps a 20-call reserve before spending leftover quota on arrival quantities', async () => {
    const ceda = createFakeCeda({ remaining: 45, limit: 50 });
    const db = createFakeMandiDb();
    const service = createService({ db, ceda });

    const overview = await service.getOverview({ stateId: 3 });

    // 2 probes + 18 price queries leave 25 calls; only 25 - 20 = 5 go to arrivals.
    assert.equal(priceCalls(ceda, 3).length, 18);
    const qtyCalls = quantityCalls(ceda, 3);
    assert.equal(qtyCalls.length, 5);
    assert.equal(ceda.calls.length, 25);
    assert.equal(service.getQuotaState().remaining, 20);
    assert.equal(service.getQuotaState().limit, 50);

    const expectedWithArrival = MANDI_CATALOG.slice(0, 5).map((item) => item.id);
    const withArrival = overview.items.filter((item) => item.arrival).map((item) => item.id);
    assert.deepEqual(withArrival, expectedWithArrival);

    // At the reserve floor no more arrival queries are attempted.
    const again = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 25);
    assert.deepEqual(again.items, overview.items);
  });

  test('single-flight: concurrent loads share one refresh and persist rows progressively', async () => {
    const pending = [];
    let hold = true;
    const ceda = createFakeCeda({
      failFor: (call) => {
        if (hold && call.path === 'prices' && call.body.state_id === 3) {
          return new Promise((resolve) => {
            pending.push(() => resolve(null));
          });
        }
        return null;
      },
    });
    const db = createFakeMandiDb();
    const service = createService({ db, ceda, refreshWaitMs: 25 });

    const [first, second] = await Promise.all([
      service.getOverview({ stateId: 3 }),
      service.getOverview({ stateId: 3 }),
    ]);

    // Both callers time out waiting for the slow refresh and get the same
    // in-progress board; only one probe sequence and six price queries started.
    for (const result of [first, second]) {
      assert.equal(result.refreshing, true);
      assert.equal(result.partial, true);
      assert.equal(result.stale, false);
      assert.equal(result.dataAsOf, null);
      assert.equal(result.fetchedAt, null);
      assert.match(result.notice, /Fetching the latest mandi rates for Punjab/);
      assert.ok(result.items.every((item) => item.status === 'unavailable' && item.price === null));
    }
    assert.equal(priceCalls(ceda, 0).length, 2);
    assert.equal(priceCalls(ceda, 3).length, 6);
    assert.equal(pending.length, 6);

    // Let four queries finish; each row is stored before the next one starts.
    for (let index = 0; index < 4; index += 1) pending.shift()();
    await waitFor(() => pending.length === 6 && priceCalls(ceda, 3).length === 10, 'four items to persist');

    const midway = await service.getOverview({ stateId: 3 });
    assert.equal(midway.refreshing, true);
    assert.equal(midway.partial, true);
    assert.equal(midway.dataAsOf, DEFAULT_ANCHOR);
    assert.match(midway.notice, /Fetching fresh rates from CEDA Agmarknet/);
    const loaded = midway.items.filter((item) => item.status === 'ok');
    assert.equal(loaded.length, 4);
    assert.ok(loaded.every((item) => item.stale === false && item.price.date === DEFAULT_ANCHOR));
    assert.equal(midway.items.filter((item) => item.status === 'unavailable').length, 14);
    assert.equal(
      [...db.rows.keys()].filter((key) => key.startsWith('price:test:3:') && db.rows.get(key).payload.status === 'ok').length,
      4,
    );

    // Release everything; the same job finishes with 18 price queries total.
    hold = false;
    while (pending.length) pending.shift()();
    let final = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      final = await service.getOverview({ stateId: 3 });
      if (!final.refreshing) break;
      await tick(5);
    }
    assert.ok(final);
    assert.equal(final.refreshing, false);
    assert.equal(final.partial, false);
    assert.equal(final.stale, false);
    assert.equal(final.notice, null);
    assert.equal(final.items.length, 18);
    assert.ok(final.items.every((item) => item.status === 'ok' && item.price.modal > 0));
    assert.equal(priceCalls(ceda, 0).length, 2);
    assert.equal(priceCalls(ceda, 3).length, 18);
    assert.equal(ceda.calls.length, 20);
  });

  test('keeps a calm partial board when one anaaj keeps failing and retries after a cooldown', async () => {
    let failMaize = true;
    const ceda = createFakeCeda({
      failFor: (call, state) => {
        if (failMaize && call.path === 'prices' && call.body.state_id === 3 && call.body.commodity_id === 4) {
          return state.fail(500);
        }
        return null;
      },
    });
    const db = createFakeMandiDb();
    const clock = { now: FIXED_NOW };
    const service = createService({ db, ceda, clock });

    const partial = await service.getOverview({ stateId: 3 });
    const maize = partial.items.find((item) => item.id === 'maize');
    assert.equal(maize.status, 'unavailable');
    assert.equal(maize.price, null);
    assert.equal(maize.arrival, null);
    assert.equal(partial.items.filter((item) => item.status === 'ok').length, 17);
    assert.equal(partial.partial, true);
    assert.equal(partial.stale, false);
    assert.equal(partial.refreshing, false);
    assert.equal(partial.dataAsOf, DEFAULT_ANCHOR);
    assert.match(partial.notice, /Some anaaj could not be refreshed right now/);
    assert.equal(db.rows.has('price:test:3:maize'), false);
    assert.equal(priceCalls(ceda, 3).length, 18);
    // 2 probes + 17 successful price rows leave 21 calls: one spare arrival query.
    assert.equal(quantityCalls(ceda, 3).length, 1);
    const callsAfterFirst = ceda.calls.length;
    assert.equal(callsAfterFirst, 21);

    // Within the cooldown the failed item is not requested again.
    const cooling = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, callsAfterFirst);
    assert.equal(cooling.partial, true);
    assert.equal(cooling.refreshing, false);
    assert.match(cooling.notice, /Some anaaj could not be refreshed right now/);

    // After a minute only the missing item is retried.
    clock.now = new Date(clock.now.getTime() + 61 * 1000);
    const retried = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, callsAfterFirst + 1);
    assert.equal(priceCalls(ceda, 3).at(-1).body.commodity_id, 4);
    assert.equal(retried.partial, true);

    // Once CEDA recovers the board completes without refetching the other 17.
    failMaize = false;
    clock.now = new Date(clock.now.getTime() + 61 * 1000);
    const complete = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, callsAfterFirst + 2);
    assert.equal(priceCalls(ceda, 3).length, 20);
    assert.equal(complete.partial, false);
    assert.equal(complete.stale, false);
    assert.equal(complete.notice, null);
    assert.ok(complete.items.every((item) => item.status === 'ok'));
    const recoveredMaize = complete.items.find((item) => item.id === 'maize');
    assert.equal(recoveredMaize.price.modal, priceValues(4, 3).modal);
    assert.equal(db.rows.get('price:test:3:maize').payload.status, 'ok');
  });

  test('reports per-item emptiness without failing the whole board', async () => {
    const ceda = createFakeCeda({ emptyCommodities: [63] });
    const service = createService({ db: createFakeMandiDb(), ceda });

    const overview = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 20);
    const masur = overview.items.find((item) => item.id === 'masur');
    assert.equal(masur.status, 'empty');
    assert.equal(masur.price, null);
    assert.equal(masur.stale, false);
    assert.equal(overview.items.filter((item) => item.status === 'ok').length, 17);
    assert.equal(overview.partial, false);
    assert.equal(overview.notice, null);
    assert.equal(overview.dataAsOf, DEFAULT_ANCHOR);
  });

  test('state with no trade rows shows calm empty cards and is not re-queried', async () => {
    const ceda = createFakeCeda({ emptyStates: [4] });
    const db = createFakeMandiDb();
    const service = createService({ db, ceda });

    const overview = await service.getOverview({ stateId: 4 });
    assert.equal(overview.configured, true);
    assert.deepEqual(overview.state, { id: 4, name: 'Chandigarh' });
    assert.equal(overview.items.length, 18);
    assert.ok(overview.items.every((item) => item.status === 'empty' && item.price === null));
    assert.equal(overview.dataAsOf, null);
    assert.equal(overview.stale, false);
    assert.equal(overview.partial, false);
    assert.equal(overview.notice, null);
    assert.equal(ceda.calls.length, 20);

    const again = await service.getOverview({ stateId: 4 });
    assert.equal(ceda.calls.length, 20);
    assert.ok(again.items.every((item) => item.status === 'empty'));
  });

  test('an empty probe sequence is remembered so the feed is not probed again', async () => {
    const ceda = createFakeCeda({ emptyCommodities: [1] });
    const db = createFakeMandiDb();
    const service = createService({ db, ceda });

    const overview = await service.getOverview({ stateId: 3 });

    assert.equal(overview.items.length, 18);
    assert.ok(overview.items.every((item) => item.status === 'empty' && item.price === null));
    assert.equal(overview.configured, true);
    assert.equal(overview.dataAsOf, null);
    assert.equal(overview.notice, null);
    assert.equal(ceda.calls.length, 6);
    assert.ok(ceda.calls.every((call) => call.path === 'prices' && call.body.state_id === 0 && call.body.commodity_id === 1));
    // Each step moves back 365 days, which crosses 29 Feb 2024 and lands on 31 Dec.
    assert.deepEqual(ceda.calls.map((call) => call.body.to_date), [
      '2026-12-30', '2025-12-30', '2024-12-30', '2023-12-31', '2022-12-31', '2021-12-31',
    ]);
    assert.equal(db.rows.has('anchor:test'), false);
    assert.equal(db.rows.get('empty:test:3').payload.stateId, 3);
    assert.ok([...db.rows.keys()].filter((key) => key.startsWith('price:test:3:')).every(
      (key) => db.rows.get(key).payload.status === 'empty',
    ));

    const again = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 6);
    assert.ok(again.items.every((item) => item.status === 'empty'));
  });

  test('maps key rejection, outages and unexpected payloads to 503 when nothing is cached', async () => {
    const expectations = [
      { mode: 'keyInvalid', code: 'MANDI_KEY_INVALID', calls: 1 },
      { mode: 'down', code: 'MANDI_UNAVAILABLE', calls: 1 },
      { mode: 'serverError', code: 'MANDI_UNAVAILABLE', calls: 1 },
      { mode: 'unexpected', code: 'MANDI_UNAVAILABLE', calls: 1 },
    ];
    for (const expectation of expectations) {
      const ceda = createFakeCeda({ mode: expectation.mode });
      const service = createService({ db: createFakeMandiDb(), ceda });
      await assert.rejects(
        service.getOverview({ stateId: 3 }),
        (error) => {
          assert.ok(error instanceof AppError);
          assert.equal(error.status, 503);
          assert.equal(error.code, expectation.code);
          assert.equal(error.message.includes(API_KEY), false);
          assert.equal(error.expose, true);
          return true;
        },
        `mode ${expectation.mode}`,
      );
      assert.equal(ceda.calls.length, expectation.calls, `mode ${expectation.mode} call count`);
    }
  });

  test('serves stale cached prices when CEDA rejects the key, is down, or errors', async () => {
    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const clock = { now: FIXED_NOW };
    const service = createService({ db, ceda, clock });

    const first = await service.getOverview({ stateId: 3 });
    assert.equal(first.stale, false);
    const callsAfterFirst = ceda.calls.length;
    assert.equal(callsAfterFirst, 20);

    // Seven hours later the six-hour price TTL has expired.
    clock.now = new Date(FIXED_NOW.getTime() + 7 * 3600 * 1000);

    ceda.state.mode = 'keyInvalid';
    const rejected = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, callsAfterFirst + 1);
    assert.equal(rejected.stale, true);
    assert.equal(rejected.partial, false);
    assert.equal(rejected.refreshing, false);
    assert.equal(rejected.dataAsOf, DEFAULT_ANCHOR);
    assert.equal(rejected.fetchedAt, FIXED_NOW.toISOString());
    assert.match(rejected.notice, /rejected the server API key/);
    assert.ok(rejected.items.every((item) => item.status === 'ok' && item.stale === true));
    assert.equal(rejected.items.find((item) => item.id === 'wheat').price.modal, priceValues(1, 3).modal);

    clock.now = new Date(clock.now.getTime() + 61 * 1000);
    ceda.state.mode = 'down';
    const down = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, callsAfterFirst + 2);
    assert.equal(down.stale, true);
    assert.match(down.notice, /live CEDA feed could not be reached just now/);
    assert.ok(down.items.every((item) => item.status === 'ok' && item.stale === true));

    clock.now = new Date(clock.now.getTime() + 61 * 1000);
    ceda.state.mode = 'serverError';
    const errored = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, callsAfterFirst + 3);
    assert.equal(errored.stale, true);
    assert.match(errored.notice, /live CEDA feed could not be reached just now/);
    assert.equal(errored.items.find((item) => item.id === 'wheat').price.modal, priceValues(1, 3).modal);
  });

  test('serves stale cache on HTTP 429, then short-circuits on persisted quota until reset', async () => {
    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const clock = { now: FIXED_NOW };
    const service = createService({ db, ceda, clock });

    await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 20);

    // Seven hours later prices are stale and the hourly window has rolled over.
    clock.now = new Date(FIXED_NOW.getTime() + 7 * 3600 * 1000);
    ceda.state.mode = 'rateLimited';
    const stale = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 21);
    assert.equal(stale.stale, true);
    assert.equal(stale.partial, false);
    assert.equal(stale.refreshing, false);
    assert.match(stale.notice, /last saved prices/i);
    assert.match(stale.notice, /hourly quota resets/i);
    assert.ok(stale.items.every((item) => item.status === 'ok' && item.stale === true));

    const quota = service.getQuotaState();
    assert.equal(quota.remaining, 0);
    assert.equal(quota.retryMinutes, 60);
    assert.equal(db.rows.get('quota:test').payload.remaining, 0);
    assert.equal(db.rows.get('quota:test').payload.resetAt, quota.resetAt);

    // A new process loads the persisted zero quota and serves stale data
    // without touching CEDA.
    const restarted = createService({ db, ceda, clock });
    const staleAgain = await restarted.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 21);
    assert.equal(staleAgain.stale, true);
    assert.match(staleAgain.notice, /hourly quota resets/i);
    assert.equal(staleAgain.items.find((item) => item.id === 'wheat').price.modal, priceValues(1, 3).modal);
  });

  test('returns MANDI_BUSY with retry minutes when quota is spent and nothing is cached, then recovers after reset', async () => {
    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const clock = { now: FIXED_NOW };
    const resetAt = new Date(FIXED_NOW.getTime() + 600 * 1000).toISOString();
    db.rows.set('quota:test', {
      cache_key: 'quota:test',
      payload: { remaining: 0, limit: 40, resetAt, observedAt: FIXED_NOW.toISOString() },
      fetched_at: new Date(FIXED_NOW.getTime()),
      expires_at: new Date(FIXED_NOW.getTime() + 660 * 1000),
    });
    const service = createService({ db, ceda, clock });

    await assert.rejects(
      service.getOverview({ stateId: 3 }),
      (error) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.status, 503);
        assert.equal(error.code, 'MANDI_BUSY');
        assert.match(error.message, /40 refreshes an hour/);
        assert.match(error.message, /about 10 minutes/);
        return true;
      },
    );
    assert.equal(ceda.calls.length, 0);

    // After the reset the same process refreshes normally.
    clock.now = new Date(new Date(resetAt).getTime() + 1000);
    const recovered = await service.getOverview({ stateId: 3 });
    assert.equal(recovered.stale, false);
    assert.equal(recovered.partial, false);
    assert.equal(recovered.notice, null);
    assert.ok(recovered.items.every((item) => item.status === 'ok'));
    assert.equal(priceCalls(ceda, 0).length, 2);
    assert.equal(priceCalls(ceda, 3).length, 18);
    assert.equal(service.getQuotaState().remaining, 20);
  });

  test('serves cached rows to a new process and survives a PostgreSQL outage with its memory mirror', async () => {
    const ceda = createFakeCeda();
    const db = createFakeMandiDb();
    const clock = { now: FIXED_NOW };
    const service = createService({ db, ceda, clock });

    const first = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 20);

    // A second process reads everything from PostgreSQL.
    const restarted = createService({ db, ceda, clock });
    const cached = await restarted.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 20);
    assert.equal(cached.fetchedAt, first.fetchedAt);
    assert.deepEqual(cached.items, first.items);

    // Six hours later prices are due again while the anchor is still fresh
    // (anchor keeps a 30 minute grace). With PostgreSQL down both reads and
    // writes fail; the in-process mirror keeps the fresh rows.
    clock.now = new Date(FIXED_NOW.getTime() + (6 * 60 + 1) * 60 * 1000);
    ceda.state.remaining = 20;
    db.failReads = true;
    db.failWrites = true;

    const refreshed = await service.getOverview({ stateId: 3 });
    assert.equal(ceda.calls.length, 38);
    assert.equal(priceCalls(ceda, 0).length, 2, 'anchor grace avoids re-probing');
    assert.equal(priceCalls(ceda, 3).length, 36);
    assert.equal(refreshed.stale, false);
    assert.equal(refreshed.partial, false);
    assert.equal(refreshed.notice, null);
    assert.ok(refreshed.items.every((item) => item.status === 'ok' && item.stale === false));
    assert.equal(refreshed.fetchedAt, clock.now.toISOString());
  });
});

// ---------------------------------------------------------------------------
// HTTP routes — unconfigured server
// ---------------------------------------------------------------------------

describe('mandi routes (unconfigured)', () => {
  let harness;
  let prefix;
  let client;

  before(async () => {
    harness = await createHarness();
    prefix = uniquePrefix();
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('hides Mandi Bhav, requires sign-in and reports it as not configured', async () => {
    const anonymous = createClient(harness.app);
    const boot = await anonymous.bootstrap();
    assert.equal(boot.body.config.mandiEnabled, false);

    const meta = await anonymous.get('/api/meta').expect(200);
    assert.equal(meta.body.mandiEnabled, false);

    const denied = await anonymous.get('/api/mandi/overview').expect(401);
    assert.equal(denied.body.error.code, 'UNAUTHENTICATED');

    client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client.post('/api/auth/register', {
      fullName: 'Mandi Setup Tester',
      email: `${prefix}-setup@cropveda.test`,
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);

    const res = await client.get('/api/mandi/overview').expect(200);
    assert.deepEqual(res.body, { configured: false, items: [] });
    assert.match(res.headers['cache-control'], /no-store/);
  });
});

// ---------------------------------------------------------------------------
// HTTP routes — configured server with a fake-backed service
// ---------------------------------------------------------------------------

describe('mandi routes (configured)', () => {
  let harness;
  let prefix;
  let client;
  let ceda;
  let db;
  let clock;
  let service;

  before(async () => {
    ceda = createFakeCeda();
    clock = { now: FIXED_NOW };
    db = createFakeMandiDb(clock);
    service = createService({ db, ceda, clock });
    harness = await createHarness({ mandi: service });
    prefix = uniquePrefix();
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('advertises Mandi Bhav and requires sign-in', async () => {
    const anonymous = createClient(harness.app);
    const boot = await anonymous.bootstrap();
    assert.equal(boot.body.config.mandiEnabled, true);

    const meta = await anonymous.get('/api/meta').expect(200);
    assert.equal(meta.body.mandiEnabled, true);

    const denied = await anonymous.get('/api/mandi/overview').expect(401);
    assert.equal(denied.body.error.code, 'UNAUTHENTICATED');

    client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client.post('/api/auth/register', {
      fullName: 'Mandi Route Tester',
      email: `${prefix}-farmer@cropveda.test`,
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);
  });

  test('returns the All India overview by default', async () => {
    const res = await client.get('/api/mandi/overview').expect(200);
    assert.match(res.headers['cache-control'], /no-store/);
    assert.equal(res.body.configured, true);
    assert.deepEqual(res.body.state, { id: 0, name: 'All India' });
    assert.equal(res.body.dataAsOf, DEFAULT_ANCHOR);
    assert.equal(res.body.stale, false);
    assert.equal(res.body.refreshing, false);
    assert.equal(res.body.items.length, 18);
    assert.ok(res.body.items.every((item) => item.status === 'ok' && item.image.startsWith('/grains/')));
    assert.equal(res.body.items.find((item) => item.id === 'wheat').price.modal, priceValues(1, 0).modal);
    assert.equal(JSON.stringify(res.body).includes(API_KEY), false);
    // 2 All India probes + 17 remaining items (wheat came from the probe row)
    // leave 21 calls, so exactly one arrival query fits above the 20-call reserve.
    assert.equal(priceCalls(ceda, 0).length, 19);
    assert.equal(quantityCalls(ceda, 0).length, 1);
    assert.equal(ceda.calls.length, 20);
  });

  test('serves a chosen state and strictly validates the query', async () => {
    const before = ceda.calls.length;
    const res = await client.get('/api/mandi/overview?state=3').expect(200);
    assert.deepEqual(res.body.state, { id: 3, name: 'Punjab' });
    assert.equal(res.body.items.length, 18);
    assert.equal(res.body.items.find((item) => item.id === 'wheat').price.modal, priceValues(1, 3).modal);
    assert.equal(ceda.calls.length - before, 18);
    const afterState = ceda.calls.length;

    const blank = await client.get('/api/mandi/overview?state=').expect(200);
    assert.deepEqual(blank.body.state, { id: 0, name: 'All India' });

    const invalid = [
      ['?state=99', 'Choose a valid Indian state or union territory.'],
      ['?state=abc', 'Choose a valid state.'],
      ['?state=-1', 'Choose a valid state.'],
      ['?state=1.5', 'Choose a valid state.'],
      ['?state=1&state=2', 'Choose a valid state.'],
    ];
    for (const [query, message] of invalid) {
      const bad = await client.get(`/api/mandi/overview${query}`).expect(400);
      assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
      assert.equal(bad.body.error.fields.state, message, query);
    }

    const extra = await client.get('/api/mandi/overview?state=3&extra=1').expect(400);
    assert.equal(extra.body.error.code, 'VALIDATION_ERROR');

    assert.equal(ceda.calls.length, afterState, 'rejected queries never reach CEDA');
  });
});

// ---------------------------------------------------------------------------
// HTTP route guards — rate limit and error mapping
// ---------------------------------------------------------------------------

describe('mandi route guards', () => {
  let harness;
  let prefix;
  let client;

  before(async () => {
    const stub = {
      configured: true,
      getOverview: async ({ stateId }) => ({ configured: true, state: { id: stateId, name: 'All India' }, items: [] }),
      getQuotaState: () => ({ remaining: 10, retryMinutes: null }),
    };
    harness = await createHarness({
      mandi: stub,
      mutateConfig: (config) => {
        config.rateLimits = { ...config.rateLimits, mandi: { windowMs: 60_000, limit: 2 } };
      },
    });
    prefix = uniquePrefix();
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('rate limits Mandi Bhav per signed-in user with the standard error shape', async () => {
    client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client.post('/api/auth/register', {
      fullName: 'Mandi Limit Tester',
      email: `${prefix}-limit@cropveda.test`,
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);

    const first = await client.get('/api/mandi/overview?state=3').expect(200);
    assert.equal(first.body.configured, true);
    const second = await client.get('/api/mandi/overview?state=3').expect(200);
    assert.equal(second.body.state.id, 3);

    const third = await client.get('/api/mandi/overview?state=3').expect(429);
    assert.equal(third.body.error.code, 'RATE_LIMITED');
    assert.ok(third.headers['ratelimit'] !== undefined || third.headers['ratelimit-policy'] !== undefined);
  });

  test('maps service failures to safe 503 responses', async () => {
    const cases = [
      {
        error: new AppError(503, 'MANDI_KEY_INVALID', 'The CEDA Agmarknet key was rejected. Check CEDA_API_KEY on the server.', { expose: true }),
        code: 'MANDI_KEY_INVALID',
        message: 'The CEDA Agmarknet key was rejected. Check CEDA_API_KEY on the server.',
      },
      {
        error: new AppError(503, 'MANDI_BUSY', 'The Mandi Bhav price feed allows only 40 refreshes an hour and that quota is used up. Please try again in about 5 minutes.', { expose: true }),
        code: 'MANDI_BUSY',
        message: 'The Mandi Bhav price feed allows only 40 refreshes an hour and that quota is used up. Please try again in about 5 minutes.',
      },
      {
        error: new Error('internal socket detail'),
        code: 'MANDI_UNAVAILABLE',
        message: 'Mandi prices are not available right now. Please try again shortly.',
      },
    ];
    for (const entry of cases) {
      const failPrefix = uniquePrefix();
      const failing = {
        configured: true,
        getOverview: async () => {
          throw entry.error;
        },
        getQuotaState: () => ({ remaining: 0, retryMinutes: 5 }),
      };
      const failingHarness = await createHarness({ mandi: failing });
      try {
        const c = createClient(failingHarness.app);
        await c.bootstrap();
        const registered = await c.post('/api/auth/register', {
          fullName: 'Mandi Failure Tester',
          email: `${failPrefix}-fail@cropveda.test`,
          password: TEST_PASSWORD,
        }).expect(201);
        c.setCsrf(registered.body.csrfToken);

        const res = await c.get('/api/mandi/overview?state=3').expect(503);
        assert.equal(res.body.error.code, entry.code);
        assert.equal(res.body.error.message, entry.message);
        assert.equal(JSON.stringify(res.body).includes('socket detail'), false);
        assert.equal(JSON.stringify(res.body).includes(API_KEY), false);
      } finally {
        await cleanupTestUsers(failingHarness.db, failPrefix).catch(() => {});
        await failingHarness.cleanup();
      }
    }
  });
});
