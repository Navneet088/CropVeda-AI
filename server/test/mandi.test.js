import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../src/errors.js';
import { loadConfig } from '../src/config.js';
import {
  buildDataGovSnapshot,
  createMandiService,
  extractDataGovRecords,
  normalizeDataGovRecords,
  parseDataGovDate,
  toMandiAppError,
} from '../src/services/mandi.js';
import {
  MANDI_CATALOG,
  MANDI_CATEGORIES,
  MANDI_MIN_DATE,
  isValidMandiDate,
  matchMandiCommodity,
  matchMandiItemId,
  matchMandiStateIds,
} from '../src/services/mandiCatalog.js';
import {
  TEST_PASSWORD,
  cleanupTestUsers,
  createClient,
  createHarness,
  uniquePrefix,
} from './helpers.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIXED_NOW = new Date('2027-01-01T07:30:00.000Z');
const DEFAULT_ANCHOR = '2027-01-01';
const API_KEY = 'test-datagov-key-1234567890abcdef';
const META_KEY = 'dgov:test:meta';
const DAY_PREFIX = 'dgov:test:day:';
const dayKey = (date) => `${DAY_PREFIX}${date}`;
const DAY_MS = 86400000;
const SILENT_LOGGER = { info() {}, warn() {}, error() {}, debug() {} };

// One real data.gov.in commodity label per catalog item.
const FEED_NAMES = Object.freeze({
  wheat: 'Wheat',
  paddy: 'Paddy(Common)',
  rice: 'Rice',
  maize: 'Maize',
  jowar: 'Jowar(Sorghum)',
  bajra: 'Bajra(Pearl Millet/Cumbu)',
  ragi: 'Ragi(Finger Millet)',
  kodo: 'Kodo Millet(Varagu)',
  kutki: 'Kutki',
  barley: 'Barley(Jau)',
  chana: 'Bengal Gram(Gram)(Whole)',
  tur: 'Red gram/Arhar/Tur(whole)',
  urad: 'Black Gram(Urd Beans)(Whole)',
  moong: 'Green Gram(Moong)(Whole)',
  masur: 'Lentil',
  matar: 'Field Pea',
  lobia: 'Cowpea(Lobia)',
  sem: 'Field Bean',
  guar: 'Guar Seed',
  groundnut: 'Ground Nut Seed',
  mustard: 'Mustard',
  soybean: 'Soyabean',
  til: 'Sesamum(Sesame,Gingelly,Til)',
  sunflower: 'Sunflower',
  castor: 'Castor Seed',
});

// ---------------------------------------------------------------------------
// Fixtures and fakes
// ---------------------------------------------------------------------------

function priceFor(itemId, shift = 0) {
  const index = MANDI_CATALOG.findIndex((item) => item.id === itemId);
  return 2000 + index * 10 + shift;
}

function feedRecord(itemId, {
  state = 'Punjab',
  date = '01/01/2027',
  commodity = FEED_NAMES[itemId],
  modal = null,
  min = null,
  max = null,
  ...rest
} = {}) {
  const base = modal === null ? priceFor(itemId) : modal;
  return {
    state,
    district: 'Ludhiana',
    market: 'Ludhiana',
    commodity,
    variety: '',
    grade: 'FAQ',
    arrival_date: date,
    min_price: String(min === null ? base - 50 : min),
    max_price: String(max === null ? base + 150 : max),
    modal_price: String(base),
    ...rest,
  };
}

function fullFeed(date = '01/01/2027', state = 'Punjab', priceShift = 0) {
  return MANDI_CATALOG.map((item) => feedRecord(item.id, {
    state,
    date,
    modal: priceFor(item.id) + priceShift,
  }));
}

function jsonResponse(payload, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function createDataGovFetch(initialRecords = []) {
  const state = {
    records: initialRecords,
    total: null,
    updatedDate: '2027-01-01T06:00:00Z',
    calls: [],
    handler: null,
  };

  function defaultPage(url) {
    const limit = Number(url.searchParams.get('limit') || 0);
    const offset = Number(url.searchParams.get('offset') || 0);
    const records = limit > 0 ? state.records.slice(offset, offset + limit) : [];
    return jsonResponse({
      total: state.total === null ? state.records.length : state.total,
      count: records.length,
      limit,
      offset,
      records,
      updated_date: state.updatedDate,
    });
  }

  async function fetchImpl(input, init) {
    const url = new URL(String(input));
    const call = {
      url,
      apiKey: url.searchParams.get('api-key'),
      format: url.searchParams.get('format'),
      limit: Number(url.searchParams.get('limit')),
      offset: Number(url.searchParams.get('offset')),
      init,
    };
    state.calls.push(call);
    if (state.handler) return state.handler(url, init, call, state);
    return defaultPage(url);
  }

  return { fetchImpl, state, defaultPage };
}

function createFakeDb(clock) {
  const state = {
    rows: new Map(),
    failReads: false,
    failWrites: false,
    queries: [],
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const db = {
    async query(sql, params = []) {
      state.queries.push({
        sql,
        params: params.map((value) => (value instanceof Date ? new Date(value) : value)),
      });
      if (sql.includes('INSERT INTO mandi_price_cache')) {
        if (state.failWrites) throw new Error('database write unavailable');
        const [key, payloadJson, expiresAt] = params;
        state.rows.set(key, {
          payload: JSON.parse(payloadJson),
          fetched_at: new Date(clock.now),
          expires_at: new Date(expiresAt),
        });
        return { rows: [] };
      }
      if (sql.includes('SELECT payload, fetched_at, expires_at')) {
        if (state.failReads) throw new Error('database read unavailable');
        const row = state.rows.get(params[0]);
        return {
          rows: row ? [{
            payload: clone(row.payload),
            fetched_at: new Date(row.fetched_at),
            expires_at: new Date(row.expires_at),
          }] : [],
        };
      }
      if (sql.includes('SELECT cache_key, expires_at')) {
        if (state.failReads) throw new Error('database read unavailable');
        const prefix = String(params[0] || '').replace(/%+$/, '');
        return {
          rows: [...state.rows.entries()]
            .filter(([key]) => key.startsWith(prefix))
            .map(([cacheKey, row]) => ({
              cache_key: cacheKey,
              expires_at: new Date(row.expires_at),
            })),
        };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
    seed(key, payload, { fetchedAt = clock.now, expiresAt } = {}) {
      assert.ok(expiresAt, 'seed() needs an explicit expiry');
      state.rows.set(key, {
        payload: clone(payload),
        fetched_at: new Date(fetchedAt),
        expires_at: new Date(expiresAt),
      });
    },
  };

  return { db, state };
}

function makeClock(start = FIXED_NOW) {
  return { now: new Date(start) };
}

function makeConfig(overrides = {}) {
  return {
    mandi: {
      apiKey: API_KEY,
      legacyKeyAlias: false,
      baseUrl: 'https://api.data.gov.in/resource/test-resource',
      timeoutMs: 30000,
      cacheTtlMinutes: 360,
      archiveTtlDays: 30,
      cacheNamespace: 'test',
      ...overrides,
    },
  };
}

function makeService({
  db,
  fetchImpl,
  clock = makeClock(),
  config = makeConfig(),
  logger = SILENT_LOGGER,
  refreshWaitMs = 50,
} = {}) {
  return createMandiService({
    config,
    db,
    logger,
    fetchImpl,
    now: () => new Date(clock.now),
    refreshWaitMs,
  });
}

function dayPayloadFor(records, { fetchedAt = FIXED_NOW.toISOString(), updatedAt = '2027-01-01T06:00:00Z' } = {}) {
  const snapshot = buildDataGovSnapshot(records);
  assert.ok(snapshot.anchorDate, 'fixture needs at least one dated record');
  return {
    date: snapshot.anchorDate,
    quotes: snapshot.quotes,
    counts: {
      records: snapshot.total,
      matched: snapshot.matched,
      fetched: records.length,
    },
    updatedAt,
    fetchedAt,
  };
}

function seedMetaRow(db, clock, {
  anchorDate = DEFAULT_ANCHOR,
  expiresInMs = 60 * 60000,
  records = MANDI_CATALOG.length,
  matched = MANDI_CATALOG.length,
  pages = 1,
  fetchedAt = FIXED_NOW.toISOString(),
} = {}) {
  db.seed(META_KEY, {
    anchorDate,
    records,
    matched,
    pages,
    updatedAt: '2027-01-01T06:00:00Z',
    fetchedAt,
  }, {
    fetchedAt: new Date(clock.now),
    expiresAt: new Date(clock.now.getTime() + expiresInMs),
  });
}

function seedDayRow(db, clock, records, {
  expiresInMs = 30 * DAY_MS,
  fetchedAt = FIXED_NOW.toISOString(),
} = {}) {
  const payload = dayPayloadFor(records, { fetchedAt });
  db.seed(dayKey(payload.date), payload, {
    fetchedAt: new Date(clock.now),
    expiresAt: new Date(clock.now.getTime() + expiresInMs),
  });
  return payload;
}

function tick(ms = 5) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForBoard(service, params = {}, { attempts = 100, delay = 10 } = {}) {
  let board = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    board = await service.getOverview(params);
    if (!board.refreshing) return board;
    await tick(delay);
  }
  return board;
}

async function expectAppError(promise, { status, code, messageIncludes = [], fields = null }) {
  let caught = null;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof AppError, `expected AppError, got ${caught}`);
  assert.equal(caught.status, status);
  assert.equal(caught.code, code);
  for (const fragment of messageIncludes) {
    assert.ok(caught.message.includes(fragment), `expected "${caught.message}" to include "${fragment}"`);
  }
  if (fields) assert.deepEqual(caught.fields, fields);
  return caught;
}

// ---------------------------------------------------------------------------
// Catalog and matchers
// ---------------------------------------------------------------------------

describe('mandi catalog and data.gov.in matchers', () => {
  test('lists all 25 anaaj with local photos and credits', () => {
    assert.equal(MANDI_CATALOG.length, 25);
    assert.equal(new Set(MANDI_CATALOG.map((item) => item.id)).size, 25);
    assert.deepEqual(MANDI_CATEGORIES.map((category) => category.id), ['cereals', 'pulses', 'oilseeds']);
    assert.equal(MANDI_CATALOG.filter((item) => item.category === 'cereals').length, 10);
    assert.equal(MANDI_CATALOG.filter((item) => item.category === 'pulses').length, 9);
    assert.equal(MANDI_CATALOG.filter((item) => item.category === 'oilseeds').length, 6);

    for (const item of MANDI_CATALOG) {
      assert.ok(item.name && item.localName && item.imageAlt, item.id);
      assert.ok(MANDI_CATEGORIES.some((category) => category.id === item.category), item.id);
      assert.match(item.image, /^\/grains\/[a-z]+\.webp$/);
      const file = path.join(ROOT_DIR, 'web', 'public', item.image.replace(/^\//, ''));
      assert.ok(fs.existsSync(file), `${item.image} is missing`);
      assert.ok(fs.statSync(file).size > 1000, `${item.image} looks empty`);
      assert.ok(item.credit?.author, `${item.id} credit author`);
      assert.ok(item.credit?.license, `${item.id} credit license`);
      assert.ok(item.credit?.sourceUrl, `${item.id} credit source`);
    }

    for (const id of ['kodo', 'kutki', 'matar', 'lobia', 'sem', 'guar', 'castor']) {
      assert.ok(MANDI_CATALOG.some((item) => item.id === id), id);
    }
  });

  test('maps data.gov.in state names and aliases onto state ids', () => {
    assert.deepEqual(matchMandiStateIds('Punjab'), [3]);
    assert.deepEqual(matchMandiStateIds('Jammu & Kashmir'), [1]);
    assert.deepEqual(matchMandiStateIds('Jammu and Kashmir'), [1]);
    assert.deepEqual(matchMandiStateIds('NCT of Delhi'), [7]);
    assert.deepEqual(matchMandiStateIds('Delhi'), [7]);
    assert.deepEqual(matchMandiStateIds('Keralam'), [32]);
    assert.deepEqual(matchMandiStateIds('Orissa'), [21]);
    assert.deepEqual(matchMandiStateIds('Pondicherry'), [34]);
    assert.deepEqual(matchMandiStateIds('Uttaranchal'), [5]);
    assert.deepEqual(matchMandiStateIds('Chattisgarh'), [22]);
    assert.deepEqual(matchMandiStateIds('Dadra and Nagar Haveli and Daman and Diu'), [25, 26]);
    assert.deepEqual(matchMandiStateIds('  tamil   nadu '), [33]);
    assert.deepEqual(matchMandiStateIds('Atlantis'), []);
    assert.deepEqual(matchMandiStateIds(''), []);
    assert.deepEqual(matchMandiStateIds(null), []);
  });

  test('matches every catalog item label and separates whole from dal forms', () => {
    for (const [id, label] of Object.entries(FEED_NAMES)) {
      assert.equal(matchMandiItemId(label), id, label);
    }

    assert.deepEqual(matchMandiCommodity('Wheat'), { itemId: 'wheat', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('  WHEAT  '), { itemId: 'wheat', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Bengal Gram(Gram)(Whole)'), { itemId: 'chana', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Kabuli Chana(Chickpeas-White)'), { itemId: 'chana', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Bengal Gram Dal (Chana Dal)'), { itemId: 'chana', form: 'secondary' });
    assert.deepEqual(matchMandiCommodity('Red gram dal'), { itemId: 'tur', form: 'secondary' });
    assert.deepEqual(matchMandiCommodity('Black Gram(Urd Beans)(Whole)'), { itemId: 'urad', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Green Gram Dal'), { itemId: 'moong', form: 'secondary' });
    assert.deepEqual(matchMandiCommodity('Lentil Dal'), { itemId: 'masur', form: 'secondary' });
    assert.deepEqual(matchMandiCommodity('Peas(Dry)'), { itemId: 'matar', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Cowpea(Lobia/Karamani)'), { itemId: 'lobia', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Field Bean(Anumulu)'), { itemId: 'sem', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Guar Seed(Cluster Beans Seed)'), { itemId: 'guar', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Groundnut'), { itemId: 'groundnut', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Ground Nut Seed'), { itemId: 'groundnut', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Groundnut pods(raw)'), { itemId: 'groundnut', form: 'secondary' });
    assert.deepEqual(matchMandiCommodity('Sesamum(Sesame,Gingelly,Til)'), { itemId: 'til', form: 'primary' });
    assert.deepEqual(matchMandiCommodity('Castor Seed'), { itemId: 'castor', form: 'primary' });
  });

  test('excludes vegetables and non-anaaj commodities from the feed', () => {
    const excluded = [
      'Sweet Corn',
      'Baby Corn',
      'Green Peas',
      'Peas Wet',
      'Cowpea(Veg)',
      'Indian Beans(Seam)',
      'Beans',
      'Cluster beans',
      'Guar',
      'Gram Raw(Chholia)',
      'Pegeon Pea(Arhar Fali)',
      'Groundnut Oil',
      'Mustard Oil',
      'Sunflower Oil',
      'Rice Bran',
      'Coconut',
      'Copra',
      'Pear(Marasebu)',
      'Snakeguard',
    ];
    for (const label of excluded) {
      assert.equal(matchMandiCommodity(label), null, label);
      assert.equal(matchMandiItemId(label), null, label);
    }
    assert.equal(matchMandiCommodity(''), null);
    assert.equal(matchMandiCommodity(null), null);
  });
});

// ---------------------------------------------------------------------------
// Record parsing, normalization and snapshots
// ---------------------------------------------------------------------------

describe('data.gov.in records and snapshots', () => {
  test('parses DD/MM/YYYY arrival dates through the date validator', () => {
    assert.equal(parseDataGovDate('01/01/2027'), '2027-01-01');
    assert.equal(parseDataGovDate(' 29/02/2024 '), '2024-02-29');
    assert.equal(parseDataGovDate('29/02/2025'), null);
    assert.equal(parseDataGovDate('2027-01-01'), null);
    assert.equal(parseDataGovDate('1/1/2027'), null);
    assert.equal(parseDataGovDate(''), null);
    assert.equal(parseDataGovDate(null), null);
    assert.equal(parseDataGovDate(1012027), null);
    assert.equal(isValidMandiDate('2027-01-01'), true);
    assert.equal(isValidMandiDate('2027-02-30'), false);
  });

  test('extracts records from the data.gov.in envelope', () => {
    const records = [{ commodity: 'Wheat' }];
    assert.deepEqual(extractDataGovRecords(records), records);
    assert.deepEqual(extractDataGovRecords({ records }), records);
    assert.equal(extractDataGovRecords({ data: [] }), null);
    assert.equal(extractDataGovRecords({ records: 'nope' }), null);
    assert.equal(extractDataGovRecords(null), null);
  });

  test('normalizes and filters raw records', () => {
    const records = [
      feedRecord('wheat', { modal: 2200.126, min: '2300', max: '2000' }),
      feedRecord('paddy', { modal: 0 }),
      feedRecord('rice', { modal: '' }),
      feedRecord('maize', { min: '0', max: '-5' }),
      feedRecord('jowar', { date: '31/02/2027' }),
      feedRecord('bajra', { state: 'Atlantis' }),
      feedRecord('ragi', { commodity: 'Sweet Corn' }),
      feedRecord('chana', { commodity: 'Bengal Gram Dal (Chana Dal)' }),
      feedRecord('wheat', { state: 'Dadra and Nagar Haveli and Daman and Diu' }),
      null,
      'bad',
    ];
    const rows = normalizeDataGovRecords(records);
    assert.equal(rows.length, 4);
    assert.deepEqual(rows[0], {
      date: '2027-01-01',
      stateIds: [3],
      itemId: 'wheat',
      form: 'primary',
      modal: 2200.13,
      min: 2000,
      max: 2300,
    });
    assert.deepEqual(rows[1], {
      date: '2027-01-01',
      stateIds: [3],
      itemId: 'maize',
      form: 'primary',
      modal: priceFor('maize'),
      min: null,
      max: null,
    });
    assert.equal(rows[2].itemId, 'chana');
    assert.equal(rows[2].form, 'secondary');
    assert.deepEqual(rows[3].stateIds, [25, 26]);
    assert.deepEqual(normalizeDataGovRecords(null), []);
  });

  test('aggregates latest-day quotes by state and All India, preferring whole grain', () => {
    const records = [
      feedRecord('wheat', { state: 'Punjab', date: '31/12/2026', modal: 1000 }),
      feedRecord('wheat', { state: 'Punjab', modal: 2000, min: 1800, max: 2200 }),
      feedRecord('wheat', {
        state: 'Punjab',
        modal: 2400,
        min: 2100,
        max: 2600,
        market: 'Amritsar',
      }),
      feedRecord('wheat', { state: 'Haryana', modal: 2100, min: 1900, max: 2300 }),
      feedRecord('chana', { state: 'Punjab', modal: 5000, min: 4800, max: 5200 }),
      feedRecord('chana', {
        state: 'Punjab',
        commodity: 'Bengal Gram Dal (Chana Dal)',
        modal: 7000,
        min: 6800,
        max: 7200,
      }),
      feedRecord('tur', {
        state: 'Kerala',
        commodity: 'Red gram dal',
        modal: 9000,
        min: 8800,
        max: 9200,
      }),
      feedRecord('wheat', { state: 'Punjab', commodity: 'Sweet Corn', modal: 1500 }),
    ];
    const snapshot = buildDataGovSnapshot(records);
    assert.equal(snapshot.anchorDate, '2027-01-01');
    assert.equal(snapshot.total, 8);
    assert.equal(snapshot.matched, 6);

    assert.deepEqual(snapshot.quotes['3'].wheat, {
      modal: 2200,
      min: 1800,
      max: 2600,
      date: '2027-01-01',
    });
    assert.deepEqual(snapshot.quotes['6'].wheat, {
      modal: 2100,
      min: 1900,
      max: 2300,
      date: '2027-01-01',
    });
    assert.equal(snapshot.quotes['0'].wheat.modal, 2166.67);
    assert.equal(snapshot.quotes['0'].wheat.min, 1800);
    assert.equal(snapshot.quotes['0'].wheat.max, 2600);

    // Punjab has a whole-grain chana row, so its dal row is ignored.
    assert.deepEqual(snapshot.quotes['3'].chana, {
      modal: 5000,
      min: 4800,
      max: 5200,
      date: '2027-01-01',
    });
    assert.equal(snapshot.quotes['0'].chana.modal, 5000);

    // Kerala only lists tur dal, so the secondary form fills the card.
    assert.equal(snapshot.quotes['32'].tur.modal, 9000);
    assert.equal(snapshot.quotes['0'].tur.modal, 9000);
  });

  test('maps combined union territory rows to both state ids', () => {
    const snapshot = buildDataGovSnapshot([
      feedRecord('wheat', {
        state: 'Dadra and Nagar Haveli and Daman and Diu',
        modal: 2000,
      }),
      feedRecord('wheat', { state: 'Punjab', modal: 2200 }),
    ]);
    assert.equal(snapshot.quotes['25'].wheat.modal, 2000);
    assert.equal(snapshot.quotes['26'].wheat.modal, 2000);
    assert.equal(snapshot.quotes['0'].wheat.modal, 2100);
  });

  test('anchors on the newest dated modal price even when no catalog row matches', () => {
    const snapshot = buildDataGovSnapshot([
      feedRecord('wheat', { date: '31/12/2026', modal: 2000 }),
      feedRecord('wheat', { date: '01/01/2027', state: 'Atlantis', modal: 2000 }),
      feedRecord('wheat', { date: '02/01/2027', modal: 0 }),
    ]);
    assert.equal(snapshot.anchorDate, '2027-01-01');
    assert.deepEqual(snapshot.quotes, {});
    assert.equal(snapshot.matched, 0);
    assert.equal(snapshot.total, 3);

    assert.deepEqual(buildDataGovSnapshot([]), {
      anchorDate: null,
      quotes: {},
      matched: 0,
      total: 0,
    });
    assert.deepEqual(buildDataGovSnapshot([{ arrival_date: 'bad' }]), {
      anchorDate: null,
      quotes: {},
      matched: 0,
      total: 1,
    });
    assert.deepEqual(buildDataGovSnapshot(null), {
      anchorDate: null,
      quotes: {},
      matched: 0,
      total: 0,
    });
  });

  test('toMandiAppError wraps unknown failures and passes AppErrors through', () => {
    const wrapped = toMandiAppError(new Error('boom'));
    assert.ok(wrapped instanceof AppError);
    assert.equal(wrapped.status, 503);
    assert.equal(wrapped.code, 'MANDI_UNAVAILABLE');
    assert.equal(wrapped.expose, true);
    assert.match(wrapped.message, /Mandi prices are not available right now/);

    const existing = new AppError(400, 'CUSTOM', 'Custom message', { expose: true });
    assert.equal(toMandiAppError(existing), existing);
  });
});

// ---------------------------------------------------------------------------
// Environment configuration
// ---------------------------------------------------------------------------

describe('mandi configuration', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/cropveda_test',
    SESSION_SECRET: 's'.repeat(40),
    ML_INTERNAL_TOKEN: 'm'.repeat(20),
  };

  test('reads DATA_GOV_API_KEY and applies data.gov.in defaults', () => {
    const config = loadConfig({ ...baseEnv, DATA_GOV_API_KEY: 'new-key' });
    assert.equal(config.mandi.apiKey, 'new-key');
    assert.equal(config.mandi.legacyKeyAlias, false);
    assert.equal(
      config.mandi.baseUrl,
      'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070',
    );
    assert.equal(config.mandi.timeoutMs, 30000);
    assert.equal(config.mandi.cacheTtlMinutes, 360);
    assert.equal(config.mandi.archiveTtlDays, 30);
    assert.equal(config.mandi.cacheNamespace, 'v1');
  });

  test('keeps CEDA_API_KEY as a legacy fallback only', () => {
    const canonical = loadConfig({
      ...baseEnv,
      DATA_GOV_API_KEY: 'canonical',
      CEDA_API_KEY: 'legacy',
    });
    assert.equal(canonical.mandi.apiKey, 'canonical');
    assert.equal(canonical.mandi.legacyKeyAlias, false);

    const legacy = loadConfig({ ...baseEnv, CEDA_API_KEY: ' legacy ' });
    assert.equal(legacy.mandi.apiKey, 'legacy');
    assert.equal(legacy.mandi.legacyKeyAlias, true);

    const blankCanonical = loadConfig({
      ...baseEnv,
      DATA_GOV_API_KEY: '  ',
      CEDA_API_KEY: 'legacy',
    });
    assert.equal(blankCanonical.mandi.apiKey, 'legacy');
    assert.equal(blankCanonical.mandi.legacyKeyAlias, true);

    const none = loadConfig({ ...baseEnv });
    assert.equal(none.mandi.apiKey, '');
    assert.equal(none.mandi.legacyKeyAlias, false);
  });

  test('normalizes and validates data.gov.in overrides', () => {
    const config = loadConfig({
      ...baseEnv,
      DATA_GOV_API_KEY: 'k',
      DATA_GOV_BASE_URL: 'https://example.test/resource///',
      DATA_GOV_TIMEOUT_MS: '5000',
      MANDI_CACHE_TTL_MINUTES: '15',
      MANDI_ARCHIVE_TTL_DAYS: '7',
      MANDI_CACHE_NAMESPACE: ' test-ns ',
    });
    assert.equal(config.mandi.baseUrl, 'https://example.test/resource');
    assert.equal(config.mandi.timeoutMs, 5000);
    assert.equal(config.mandi.cacheTtlMinutes, 15);
    assert.equal(config.mandi.archiveTtlDays, 7);
    assert.equal(config.mandi.cacheNamespace, 'test-ns');

    assert.throws(
      () => loadConfig({ ...baseEnv, DATA_GOV_TIMEOUT_MS: '1000' }),
      /DATA_GOV_TIMEOUT_MS/,
    );
    assert.throws(
      () => loadConfig({ ...baseEnv, DATA_GOV_TIMEOUT_MS: 'abc' }),
      /DATA_GOV_TIMEOUT_MS/,
    );
    assert.throws(
      () => loadConfig({ ...baseEnv, MANDI_CACHE_TTL_MINUTES: '2' }),
      /MANDI_CACHE_TTL_MINUTES/,
    );
    assert.throws(
      () => loadConfig({ ...baseEnv, MANDI_ARCHIVE_TTL_DAYS: '0' }),
      /MANDI_ARCHIVE_TTL_DAYS/,
    );
    assert.throws(
      () => loadConfig({ ...baseEnv, MANDI_ARCHIVE_TTL_DAYS: '367' }),
      /MANDI_ARCHIVE_TTL_DAYS/,
    );
    assert.ok(MANDI_MIN_DATE);
  });
});

// ---------------------------------------------------------------------------
// Mandi service
// ---------------------------------------------------------------------------

describe('mandi service (data.gov.in)', () => {
  test('stays unconfigured without a key and never calls upstream', async () => {
    const clock = makeClock();
    const { db, state } = createFakeDb(clock);
    const fetch = createDataGovFetch(fullFeed());
    const service = makeService({
      db,
      fetchImpl: fetch.fetchImpl,
      clock,
      config: makeConfig({ apiKey: '   ' }),
    });
    assert.equal(service.configured, false);
    assert.equal(service.provider, 'data-gov-in');
    assert.equal(service.getRetryMinutes(), null);
    await expectAppError(service.getOverview(), {
      status: 503,
      code: 'MANDI_NOT_CONFIGURED',
      messageIncludes: ['DATA_GOV_API_KEY'],
    });
    assert.equal(fetch.state.calls.length, 0);
    assert.equal(state.rows.size, 0);
  });

  test('warns when using the legacy CEDA_API_KEY alias', () => {
    const logs = [];
    const logger = {
      info(...args) { logs.push(args); },
      warn(...args) { logs.push(args); },
      error(...args) { logs.push(args); },
      debug(...args) { logs.push(args); },
    };
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    const fetch = createDataGovFetch(fullFeed());
    createMandiService({
      config: makeConfig({ legacyKeyAlias: true }),
      db,
      logger,
      fetchImpl: fetch.fetchImpl,
      now: () => new Date(clock.now),
      refreshWaitMs: 0,
    });
    assert.ok(logs.some(([meta, message]) => (
      meta?.event === 'mandi.legacy_key_alias' && /DATA_GOV_API_KEY/.test(message)
    )));
    assert.equal(JSON.stringify(logs).includes(API_KEY), false);
  });

  test('paginates the full feed, aggregates quotes and caches meta and day rows', async () => {
    const clock = makeClock();
    const { db, state: dbState } = createFakeDb(clock);
    const records = [
      feedRecord('wheat', { modal: 2000 }),
      feedRecord('wheat', { modal: 2400, market: 'Amritsar' }),
    ];
    for (let index = 0; index < 2498; index += 1) {
      records.push(feedRecord('wheat', { commodity: 'Sweet Corn', modal: 1000 }));
    }
    const fetch = createDataGovFetch(records);
    const service = makeService({
      db,
      fetchImpl: fetch.fetchImpl,
      clock,
      refreshWaitMs: 500,
    });

    const board = await service.getOverview({ stateId: 0 });
    assert.equal(board.configured, true);
    assert.equal(board.provider, 'data-gov-in');
    assert.equal(board.source.name, 'data.gov.in');
    assert.match(board.source.priceNote, /data\.gov\.in/);
    assert.deepEqual(board.state, { id: 0, name: 'All India' });
    assert.equal(board.selectedDate, null);
    assert.equal(board.feedAnchorDate, DEFAULT_ANCHOR);
    assert.deepEqual(board.availableDates, [DEFAULT_ANCHOR]);
    assert.equal(board.dataAsOf, DEFAULT_ANCHOR);
    assert.equal(board.fetchedAt, FIXED_NOW.toISOString());
    assert.equal(board.stale, false);
    assert.equal(board.partial, false);
    assert.equal(board.refreshing, false);
    assert.equal(board.notice, null);
    assert.equal(board.items.length, 25);

    const wheat = board.items.find((item) => item.id === 'wheat');
    assert.deepEqual(wheat.price, {
      modal: 2200,
      min: 1950,
      max: 2550,
      date: DEFAULT_ANCHOR,
    });
    assert.equal(wheat.arrival, null);
    assert.equal(wheat.status, 'ok');
    assert.equal('commodityId' in wheat, false);
    const paddy = board.items.find((item) => item.id === 'paddy');
    assert.equal(paddy.status, 'empty');
    assert.equal(paddy.price, null);
    assert.equal(paddy.arrival, null);
    assert.ok(board.items.every((item) => item.arrival === null));

    assert.equal(fetch.state.calls.length, 3);
    assert.deepEqual(
      fetch.state.calls.map((call) => call.offset).sort((a, b) => a - b),
      [0, 1000, 2000],
    );
    for (const call of fetch.state.calls) {
      assert.equal(call.apiKey, API_KEY);
      assert.equal(call.format, 'json');
      assert.equal(call.limit, 1000);
      assert.equal(call.url.origin, 'https://api.data.gov.in');
      assert.equal(call.url.pathname, '/resource/test-resource');
    }

    const metaRow = dbState.rows.get(META_KEY);
    assert.ok(metaRow);
    assert.equal(metaRow.expires_at.getTime(), clock.now.getTime() + 360 * 60000);
    assert.deepEqual(metaRow.payload, {
      anchorDate: DEFAULT_ANCHOR,
      records: 2500,
      matched: 2,
      pages: 3,
      updatedAt: '2027-01-01T06:00:00Z',
      fetchedAt: FIXED_NOW.toISOString(),
    });
    const dayRow = dbState.rows.get(dayKey(DEFAULT_ANCHOR));
    assert.ok(dayRow);
    assert.equal(dayRow.expires_at.getTime(), clock.now.getTime() + 30 * DAY_MS);
    assert.equal(dayRow.payload.date, DEFAULT_ANCHOR);
    assert.deepEqual(dayRow.payload.counts, { records: 2500, matched: 2, fetched: 2500 });
    assert.equal(dayRow.payload.fetchedAt, FIXED_NOW.toISOString());

    fetch.state.calls.length = 0;
    const again = await service.getOverview({ stateId: 3 });
    assert.equal(fetch.state.calls.length, 0);
    assert.deepEqual(again.state, { id: 3, name: 'Punjab' });
    assert.equal(again.items.find((item) => item.id === 'wheat').price.modal, 2200);
  });

  test('single-flights refresh and returns a loading board while the feed is slow', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    const fetch = createDataGovFetch(fullFeed());
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    fetch.state.handler = async (url) => {
      await gate;
      return fetch.defaultPage(url);
    };
    const service = makeService({
      db,
      fetchImpl: fetch.fetchImpl,
      clock,
      refreshWaitMs: 10,
    });

    const loading = await service.getOverview({ stateId: 0 });
    assert.equal(loading.refreshing, true);
    assert.equal(loading.partial, true);
    assert.equal(loading.stale, false);
    assert.equal(loading.feedAnchorDate, null);
    assert.deepEqual(loading.availableDates, []);
    assert.equal(loading.items.length, 25);
    assert.ok(loading.items.every((item) => (
      item.status === 'unavailable' && item.price === null && item.arrival === null
    )));
    assert.equal(
      loading.notice,
      'Fetching the latest mandi rates for All India from data.gov.in. Cards fill in as each anaaj arrives.',
    );

    const second = await service.getOverview({ stateId: 3 });
    assert.equal(second.refreshing, true);
    assert.ok(second.notice.includes('Fetching the latest mandi rates for Punjab from data.gov.in.'));
    await tick(5);
    assert.equal(fetch.state.calls.length, 1);

    release();
    const done = await waitForBoard(service, { stateId: 0 });
    assert.equal(done.refreshing, false);
    assert.equal(done.partial, false);
    assert.equal(done.stale, false);
    assert.equal(done.feedAnchorDate, DEFAULT_ANCHOR);
    assert.equal(done.items.filter((item) => item.status === 'ok').length, 25);
    assert.equal(fetch.state.calls.length, 1);
  });

  test('maps upstream auth, HTTP, network and shape failures without leaking the key', async () => {
    const scenarios = [
      {
        name: '401',
        handler: async () => jsonResponse({ error: 'Key not authorised' }, { status: 401 }),
        code: 'MANDI_KEY_INVALID',
        includes: ['DATA_GOV_API_KEY'],
      },
      {
        name: '403',
        handler: async () => jsonResponse({ error: 'Key not authorised' }, { status: 403 }),
        code: 'MANDI_KEY_INVALID',
        includes: ['DATA_GOV_API_KEY'],
      },
      {
        name: '400 auth',
        handler: async () => jsonResponse({ error: 'Authorization field missing' }, { status: 400 }),
        code: 'MANDI_KEY_INVALID',
        includes: ['DATA_GOV_API_KEY'],
      },
      {
        name: '400 other',
        handler: async () => jsonResponse({ error: 'bad offset' }, { status: 400 }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: '500',
        handler: async () => jsonResponse({ error: 'upstream boom' }, { status: 500 }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: 'network',
        handler: async () => { throw new Error(`failed ${API_KEY}`); },
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: 'bad json',
        handler: async () => new Response('not-json', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: 'unexpected shape',
        handler: async () => jsonResponse({ data: [] }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: 'empty feed',
        handler: async () => jsonResponse({ total: 0, count: 0, records: [] }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: 'undated feed',
        handler: async () => jsonResponse({
          total: 1,
          records: [{ arrival_date: 'bad', modal_price: '2000' }],
        }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
      {
        name: 'oversized feed',
        handler: async () => jsonResponse({
          total: 40001,
          records: [feedRecord('wheat')],
        }),
        code: 'MANDI_UNAVAILABLE',
        includes: [],
      },
    ];

    for (const scenario of scenarios) {
      const clock = makeClock();
      const { db, state } = createFakeDb(clock);
      const logs = [];
      const logger = {
        info(...args) { logs.push(args); },
        warn(...args) { logs.push(args); },
        error(...args) { logs.push(args); },
        debug(...args) { logs.push(args); },
      };
      const fetch = createDataGovFetch();
      fetch.state.handler = scenario.handler;
      const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock, logger });
      const caught = await expectAppError(service.getOverview(), {
        status: 503,
        code: scenario.code,
        messageIncludes: scenario.includes,
      });
      assert.equal(caught.message.includes(API_KEY), false, scenario.name);
      assert.equal(JSON.stringify(logs).includes(API_KEY), false, scenario.name);
      if (scenario.name === 'network') {
        assert.ok(JSON.stringify(logs).includes('[redacted]'), 'network error should be redacted');
      }
      assert.equal(fetch.state.calls.length, 1, scenario.name);
      assert.equal(state.rows.size, 0, scenario.name);
      assert.equal(service.getRetryMinutes(), null, scenario.name);
    }
  });

  test('maps 429 responses to MANDI_BUSY, counts down retry minutes and recovers', async () => {
    const clock = makeClock();
    const { db, state } = createFakeDb(clock);
    const fetch = createDataGovFetch(fullFeed());
    let rateLimited = true;
    fetch.state.handler = async (url) => {
      if (rateLimited) {
        return jsonResponse({ error: 'rate limited' }, {
          status: 429,
          headers: { 'retry-after': '120' },
        });
      }
      return fetch.defaultPage(url);
    };
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock });

    await expectAppError(service.getOverview(), {
      status: 503,
      code: 'MANDI_BUSY',
      messageIncludes: ['data.gov.in mandi price feed is busy right now', 'about 2 minutes'],
    });
    assert.equal(service.getRetryMinutes(), 2);
    assert.equal(fetch.state.calls.length, 1);

    clock.now = new Date(FIXED_NOW.getTime() + 30 * 1000);
    await expectAppError(service.getOverview(), {
      status: 503,
      code: 'MANDI_BUSY',
      messageIncludes: ['about 2 minutes'],
    });
    assert.equal(fetch.state.calls.length, 1);

    clock.now = new Date(FIXED_NOW.getTime() + 60 * 1000);
    assert.equal(service.getRetryMinutes(), 1);
    await expectAppError(service.getOverview(), {
      status: 503,
      code: 'MANDI_BUSY',
      messageIncludes: ['about 1 minute.'],
    });
    assert.equal(fetch.state.calls.length, 1);

    clock.now = new Date(FIXED_NOW.getTime() + 121 * 1000);
    rateLimited = false;
    const board = await service.getOverview();
    assert.equal(board.stale, false);
    assert.equal(board.refreshing, false);
    assert.equal(board.notice, null);
    assert.equal(board.items.length, 25);
    assert.equal(fetch.state.calls.length, 2);
    assert.equal(service.getRetryMinutes(), null);
    assert.equal(state.rows.has(META_KEY), true);
  });

  test('defaults to a five minute retry when 429 has no Retry-After header', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    const fetch = createDataGovFetch(fullFeed());
    fetch.state.handler = async () => jsonResponse({ error: 'slow down' }, { status: 429 });
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock });
    await expectAppError(service.getOverview(), {
      status: 503,
      code: 'MANDI_BUSY',
      messageIncludes: ['about 5 minutes'],
    });
    assert.equal(service.getRetryMinutes(), 5);
  });

  test('serves the last saved snapshot with honest notices when refresh fails', async () => {
    const scenarios = [
      {
        name: 'key invalid',
        handler: async () => jsonResponse({ error: 'Key not authorised' }, { status: 403 }),
        notice: 'Showing the last saved prices for this state. data.gov.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated.',
        datedNotice: 'Showing the last saved prices for 2027-01-01. data.gov.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated.',
        retryMinutes: null,
      },
      {
        name: 'rate limited',
        handler: async () => jsonResponse({ error: 'slow down' }, {
          status: 429,
          headers: { 'retry-after': '180' },
        }),
        notice: 'The data.gov.in mandi price feed is busy right now. Showing the last saved prices for this state; refresh again in about 3 minutes.',
        datedNotice: 'The data.gov.in mandi price feed is busy right now. Showing the last saved prices for 2027-01-01; refresh again in about 3 minutes.',
        retryMinutes: 3,
      },
      {
        name: 'unavailable',
        handler: async () => jsonResponse({ error: 'down' }, { status: 503 }),
        notice: 'Showing the last saved prices for this state. The live data.gov.in feed could not be reached just now; saved rates remain available.',
        datedNotice: 'Showing the last saved prices for 2027-01-01. The live data.gov.in feed could not be reached just now; saved rates remain available.',
        retryMinutes: null,
      },
      {
        name: 'empty feed',
        handler: async () => jsonResponse({ total: 0, count: 0, records: [] }),
        notice: 'Showing the last saved prices for this state. The live data.gov.in feed could not be reached just now; saved rates remain available.',
        datedNotice: 'Showing the last saved prices for 2027-01-01. The live data.gov.in feed could not be reached just now; saved rates remain available.',
        retryMinutes: null,
      },
    ];

    for (const scenario of scenarios) {
      const clock = makeClock();
      const { db, state } = createFakeDb(clock);
      seedMetaRow(db, clock, { expiresInMs: -60000 });
      const day = seedDayRow(db, clock, fullFeed());
      const fetch = createDataGovFetch();
      fetch.state.handler = scenario.handler;
      const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock });

      const board = await service.getOverview({ stateId: 3 });
      assert.equal(board.stale, true, scenario.name);
      assert.equal(board.refreshing, false, scenario.name);
      assert.equal(board.partial, false, scenario.name);
      assert.equal(board.feedAnchorDate, DEFAULT_ANCHOR, scenario.name);
      assert.deepEqual(board.availableDates, [DEFAULT_ANCHOR], scenario.name);
      assert.equal(board.dataAsOf, DEFAULT_ANCHOR, scenario.name);
      assert.equal(board.notice, scenario.notice, scenario.name);
      assert.equal(board.items.length, 25);
      assert.ok(board.items.every((item) => (
        item.status === 'ok' && item.stale === true && item.arrival === null
      )));
      assert.equal(fetch.state.calls.length, 1, scenario.name);
      assert.equal(service.getRetryMinutes(), scenario.retryMinutes, scenario.name);

      const dated = await service.getOverview({ stateId: 3, date: DEFAULT_ANCHOR });
      assert.equal(dated.selectedDate, DEFAULT_ANCHOR);
      assert.equal(dated.stale, true);
      assert.equal(dated.notice, scenario.datedNotice, `${scenario.name} dated`);
      assert.equal(fetch.state.calls.length, 1, `${scenario.name} dated uses cooldown`);

      assert.equal(state.rows.get(META_KEY).payload.anchorDate, DEFAULT_ANCHOR);
      assert.deepEqual(state.rows.get(dayKey(DEFAULT_ANCHOR)).payload, day);
    }
  });

  test('fails cleanly when every saved snapshot is expired', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    seedMetaRow(db, clock, { expiresInMs: -60000 });
    seedDayRow(db, clock, fullFeed(), { expiresInMs: -1000 });
    const fetch = createDataGovFetch();
    fetch.state.handler = async () => jsonResponse({ error: 'Key not authorised' }, { status: 403 });
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock });

    await expectAppError(service.getOverview({ stateId: 0 }), {
      status: 503,
      code: 'MANDI_KEY_INVALID',
      messageIncludes: ['DATA_GOV_API_KEY'],
    });
    assert.equal(fetch.state.calls.length, 1);
  });

  test('serves archived days immediately while a stale live feed refreshes in the background', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    seedMetaRow(db, clock, { expiresInMs: -60000 });
    const archiveDay = seedDayRow(db, clock, fullFeed('31/12/2026', 'Punjab', -100), {
      fetchedAt: '2026-12-31T09:00:00.000Z',
    });
    const fetch = createDataGovFetch(fullFeed());
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    fetch.state.handler = async (url) => {
      await gate;
      return fetch.defaultPage(url);
    };
    const service = makeService({
      db,
      fetchImpl: fetch.fetchImpl,
      clock,
      refreshWaitMs: 3000,
    });

    const startedAt = Date.now();
    const board = await service.getOverview({ stateId: 3, date: '2026-12-31' });
    const elapsed = Date.now() - startedAt;
    assert.ok(elapsed < 1000, `archive request waited ${elapsed}ms for refresh`);
    assert.equal(board.selectedDate, '2026-12-31');
    assert.equal(board.feedAnchorDate, DEFAULT_ANCHOR);
    assert.deepEqual(board.availableDates, ['2026-12-31']);
    assert.equal(board.stale, false);
    assert.equal(board.refreshing, false);
    assert.equal(board.partial, false);
    assert.equal(board.notice, null);
    assert.equal(board.fetchedAt, archiveDay.fetchedAt);
    assert.equal(
      board.items.find((item) => item.id === 'wheat').price.modal,
      priceFor('wheat') - 100,
    );

    await tick(10);
    assert.equal(fetch.state.calls.length, 1, 'background refresh should start');
    release();
    const done = await waitForBoard(service, { stateId: 0 });
    assert.equal(done.feedAnchorDate, DEFAULT_ANCHOR);
    assert.equal(done.refreshing, false);
    assert.equal(done.partial, false);
    assert.equal(done.stale, false);
    assert.deepEqual(done.availableDates, ['2026-12-31', DEFAULT_ANCHOR]);
    assert.equal(done.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat'));
  });

  test('serves saved archive days, lists availableDates and rejects bad dates', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    seedMetaRow(db, clock, { expiresInMs: 3600000 });
    seedDayRow(db, clock, fullFeed('30/12/2026', 'Punjab', -200));
    seedDayRow(db, clock, fullFeed('31/12/2026', 'Punjab', -100), {
      fetchedAt: '2026-12-31T09:00:00.000Z',
    });
    seedDayRow(db, clock, fullFeed());
    const fetch = createDataGovFetch(fullFeed());
    fetch.state.handler = async () => { throw new Error('upstream should not be called'); };
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock });

    const latest = await service.getOverview({ stateId: 0 });
    assert.equal(latest.feedAnchorDate, DEFAULT_ANCHOR);
    assert.deepEqual(latest.availableDates, ['2026-12-30', '2026-12-31', DEFAULT_ANCHOR]);
    assert.equal(latest.selectedDate, null);
    assert.equal(latest.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat'));

    const archive = await service.getOverview({ stateId: 3, date: '2026-12-31' });
    assert.equal(archive.selectedDate, '2026-12-31');
    assert.equal(archive.feedAnchorDate, DEFAULT_ANCHOR);
    assert.deepEqual(archive.availableDates, ['2026-12-30', '2026-12-31', DEFAULT_ANCHOR]);
    assert.equal(archive.dataAsOf, '2026-12-31');
    assert.equal(archive.fetchedAt, '2026-12-31T09:00:00.000Z');
    assert.equal(archive.stale, false);
    assert.equal(archive.refreshing, false);
    assert.equal(archive.partial, false);
    assert.equal(archive.notice, null);
    assert.deepEqual(archive.state, { id: 3, name: 'Punjab' });
    assert.equal(
      archive.items.find((item) => item.id === 'wheat').price.modal,
      priceFor('wheat') - 100,
    );
    assert.equal(archive.items.find((item) => item.id === 'wheat').price.date, '2026-12-31');
    assert.ok(archive.items.every((item) => item.arrival === null));

    const explicit = await service.getOverview({ stateId: 3, date: DEFAULT_ANCHOR });
    assert.equal(explicit.selectedDate, DEFAULT_ANCHOR);
    assert.equal(explicit.stale, false);
    assert.equal(explicit.notice, null);
    assert.equal(explicit.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat'));

    await expectAppError(service.getOverview({ stateId: 0, date: '2027-01-02' }), {
      status: 400,
      code: 'MANDI_DATE_AFTER_FEED',
      messageIncludes: ['up to 2027-01-01'],
      fields: { date: 'Choose a date on or before 2027-01-01.' },
    });
    await expectAppError(service.getOverview({ stateId: 0, date: '2026-12-29' }), {
      status: 404,
      code: 'MANDI_DATE_NOT_ARCHIVED',
      messageIncludes: [
        '2026-12-29',
        "data.gov.in publishes only the current day's prices",
      ],
    });

    for (const badDate of ['2027-02-30', '1999-12-31', '01-01-2027', '']) {
      await expectAppError(service.getOverview({ stateId: 0, date: badDate }), {
        status: 400,
        code: 'VALIDATION_ERROR',
        fields: { date: 'Choose a valid date.' },
      });
    }
    for (const badState of [99, -1, 1.5, 'abc']) {
      await expectAppError(service.getOverview({ stateId: badState }), {
        status: 400,
        code: 'VALIDATION_ERROR',
        fields: { state: 'Choose a valid state.' },
      });
    }
    assert.ok(MANDI_MIN_DATE <= '2000-01-01');
    assert.equal(fetch.state.calls.length, 0);
  });

  test('ignores expired and malformed day rows when building availableDates', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    seedMetaRow(db, clock, { expiresInMs: 3600000 });
    seedDayRow(db, clock, fullFeed(), { expiresInMs: 3600000 });
    seedDayRow(db, clock, fullFeed('31/12/2026'), { expiresInMs: -1000 });
    db.seed(dayKey('not-a-date'), {}, {
      expiresAt: new Date(clock.now.getTime() + 3600000),
    });
    db.seed('dgov:test:other:day:2026-12-29', {}, {
      expiresAt: new Date(clock.now.getTime() + 3600000),
    });
    const fetch = createDataGovFetch(fullFeed());
    fetch.state.handler = async () => { throw new Error('upstream should not be called'); };
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock });

    const latest = await service.getOverview({ stateId: 0 });
    assert.deepEqual(latest.availableDates, [DEFAULT_ANCHOR]);
    await expectAppError(service.getOverview({ stateId: 0, date: '2026-12-31' }), {
      status: 404,
      code: 'MANDI_DATE_NOT_ARCHIVED',
    });
    assert.equal(fetch.state.calls.length, 0);
  });

  test('archives each new feed day and reads shared cache from a fresh instance', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    const fetch = createDataGovFetch(fullFeed('01/01/2027'));
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock, refreshWaitMs: 200 });

    const first = await service.getOverview({ stateId: 0 });
    assert.equal(first.feedAnchorDate, '2027-01-01');
    assert.deepEqual(first.availableDates, ['2027-01-01']);

    clock.now = new Date('2027-01-02T08:00:00.000Z');
    fetch.state.records = fullFeed('02/01/2027', 'Punjab', 100);
    fetch.state.updatedDate = '2027-01-02T06:00:00Z';
    const second = await service.getOverview({ stateId: 0 });
    assert.equal(second.feedAnchorDate, '2027-01-02');
    assert.deepEqual(second.availableDates, ['2027-01-01', '2027-01-02']);
    assert.equal(second.fetchedAt, clock.now.toISOString());
    assert.equal(second.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat') + 100);

    const old = await service.getOverview({ stateId: 0, date: '2027-01-01' });
    assert.equal(old.selectedDate, '2027-01-01');
    assert.equal(old.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat'));
    assert.equal(old.stale, false);
    assert.equal(old.notice, null);
    assert.equal(fetch.state.calls.length, 2);

    const secondFetch = createDataGovFetch();
    secondFetch.state.handler = async () => { throw new Error('fresh instance should use shared cache'); };
    const freshService = makeService({ db, fetchImpl: secondFetch.fetchImpl, clock });
    const fromDb = await freshService.getOverview({ stateId: 0 });
    assert.equal(fromDb.feedAnchorDate, '2027-01-02');
    assert.deepEqual(fromDb.availableDates, ['2027-01-01', '2027-01-02']);
    assert.equal(fromDb.fetchedAt, clock.now.toISOString());
    assert.equal(fromDb.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat') + 100);
    assert.equal(secondFetch.state.calls.length, 0);
  });

  test('falls back to the newest saved day when meta is missing', async () => {
    const clock = makeClock();
    const { db } = createFakeDb(clock);
    seedDayRow(db, clock, fullFeed('30/12/2026'));
    const fetch = createDataGovFetch();
    fetch.state.handler = async () => jsonResponse({ error: 'down' }, { status: 503 });
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock, refreshWaitMs: 200 });

    const board = await service.getOverview({ stateId: 3 });
    assert.equal(board.feedAnchorDate, '2026-12-30');
    assert.deepEqual(board.availableDates, ['2026-12-30']);
    assert.equal(board.stale, true);
    assert.equal(board.refreshing, false);
    assert.match(board.notice, /The live data\.gov\.in feed could not be reached just now/);
    assert.equal(board.items.find((item) => item.id === 'wheat').price.modal, priceFor('wheat'));
    assert.equal(fetch.state.calls.length, 1);
  });

  test('keeps serving fetched data in memory when the database is unavailable', async () => {
    const clock = makeClock();
    const { db, state } = createFakeDb(clock);
    state.failReads = true;
    state.failWrites = true;
    const logs = [];
    const logger = {
      info(...args) { logs.push(args); },
      warn(...args) { logs.push(args); },
      error(...args) { logs.push(args); },
      debug(...args) { logs.push(args); },
    };
    const fetch = createDataGovFetch(fullFeed());
    const service = makeService({ db, fetchImpl: fetch.fetchImpl, clock, logger });

    const board = await service.getOverview({ stateId: 0 });
    assert.equal(board.stale, false);
    assert.equal(board.feedAnchorDate, DEFAULT_ANCHOR);
    assert.ok(board.items.every((item) => item.status === 'ok'));
    assert.ok(logs.some(([meta]) => meta?.event === 'mandi.cache_write_failed'));
    assert.ok(logs.some(([meta]) => meta?.event === 'mandi.cache_read_failed'));

    const again = await service.getOverview({ stateId: 3 });
    assert.equal(again.feedAnchorDate, DEFAULT_ANCHOR);
    assert.ok(again.items.every((item) => item.status === 'ok'));
    assert.equal(fetch.state.calls.length, 1);
  });
});

// ---------------------------------------------------------------------------
// HTTP routes
// ---------------------------------------------------------------------------

describe('mandi routes (unconfigured)', () => {
  let harness;
  let prefix;
  let client;

  before(async () => {
    harness = await createHarness();
    prefix = uniquePrefix();
    client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client.post('/api/auth/register', {
      fullName: 'Mandi Setup Tester',
      email: `${prefix}-setup@cropveda.test`,
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);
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

    const res = await client.get('/api/mandi/overview').expect(200);
    assert.deepEqual(res.body, { configured: false, items: [] });
    assert.match(res.headers['cache-control'], /no-store/);
  });
});

describe('mandi routes (configured)', () => {
  let harness;
  let prefix;
  let client;
  let clock;
  let fetch;
  let archiveDay;

  before(async () => {
    clock = makeClock();
    const fake = createFakeDb(clock);
    archiveDay = seedDayRow(fake.db, clock, fullFeed('31/12/2026', 'Punjab', -100), {
      fetchedAt: '2026-12-31T09:00:00.000Z',
    });
    fetch = createDataGovFetch(fullFeed('01/01/2027'));
    const service = makeService({
      db: fake.db,
      fetchImpl: fetch.fetchImpl,
      clock,
      refreshWaitMs: 500,
    });
    harness = await createHarness({ mandi: service });
    prefix = uniquePrefix();
    client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client.post('/api/auth/register', {
      fullName: 'Mandi Route Tester',
      email: `${prefix}-farmer@cropveda.test`,
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);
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
  });

  test('returns the latest overview for All India and a chosen state', async () => {
    const res = await client.get('/api/mandi/overview').expect(200);
    assert.match(res.headers['cache-control'], /no-store/);
    assert.equal(res.body.configured, true);
    assert.equal(res.body.provider, 'data-gov-in');
    assert.equal(res.body.source.name, 'data.gov.in');
    assert.deepEqual(res.body.state, { id: 0, name: 'All India' });
    assert.equal(res.body.selectedDate, null);
    assert.equal(res.body.feedAnchorDate, DEFAULT_ANCHOR);
    assert.deepEqual(res.body.availableDates, ['2026-12-31', DEFAULT_ANCHOR]);
    assert.equal(res.body.dataAsOf, DEFAULT_ANCHOR);
    assert.equal(res.body.fetchedAt, FIXED_NOW.toISOString());
    assert.equal(res.body.stale, false);
    assert.equal(res.body.partial, false);
    assert.equal(res.body.refreshing, false);
    assert.equal(res.body.notice, null);
    assert.equal(res.body.categories.length, 3);
    assert.equal(res.body.items.length, 25);
    assert.ok(res.body.items.every((item) => (
      item.status === 'ok'
      && item.price.date === DEFAULT_ANCHOR
      && item.arrival === null
      && !('commodityId' in item)
    )));
    assert.equal(
      res.body.items.find((item) => item.id === 'wheat').price.modal,
      priceFor('wheat'),
    );
    assert.equal(JSON.stringify(res.body).includes(API_KEY), false);
    assert.equal(fetch.state.calls.length, 1);

    const before = fetch.state.calls.length;
    const punjab = await client.get('/api/mandi/overview?state=3').expect(200);
    assert.deepEqual(punjab.body.state, { id: 3, name: 'Punjab' });
    assert.equal(punjab.body.items.length, 25);
    assert.equal(
      punjab.body.items.find((item) => item.id === 'wheat').price.modal,
      priceFor('wheat'),
    );
    assert.equal(fetch.state.calls.length, before);

    const kerala = await client.get('/api/mandi/overview?state=32').expect(200);
    assert.deepEqual(kerala.body.state, { id: 32, name: 'Kerala' });
    assert.equal(kerala.body.items.length, 25);
    assert.ok(kerala.body.items.every((item) => (
      item.status === 'empty' && item.price === null && item.arrival === null
    )));
    assert.equal(kerala.body.dataAsOf, null);

    const blank = await client.get('/api/mandi/overview?state=').expect(200);
    assert.deepEqual(blank.body.state, { id: 0, name: 'All India' });
    assert.equal(fetch.state.calls.length, before);
  });

  test('strictly validates state, date and extra query parameters', async () => {
    const before = fetch.state.calls.length;
    const invalid = [
      ['?state=99', 'state', 'Choose a valid Indian state or union territory.'],
      ['?state=abc', 'state', 'Choose a valid state.'],
      ['?state=-1', 'state', 'Choose a valid state.'],
      ['?state=1.5', 'state', 'Choose a valid state.'],
      ['?state=1&state=2', 'state', 'Choose a valid state.'],
      ['?date=2027-02-30', 'date', 'Choose a valid date.'],
      ['?date=1999-12-31', 'date', 'Choose a valid date.'],
      ['?date=2027-1-1', 'date', 'Choose a valid date.'],
    ];
    for (const [query, field, message] of invalid) {
      const bad = await client.get(`/api/mandi/overview${query}`).expect(400);
      assert.equal(bad.body.error.code, 'VALIDATION_ERROR', query);
      assert.equal(bad.body.error.fields[field], message, query);
    }

    const extra = await client.get('/api/mandi/overview?state=3&extra=1').expect(400);
    assert.equal(extra.body.error.code, 'VALIDATION_ERROR');

    const blankDate = await client.get('/api/mandi/overview?date=').expect(200);
    assert.equal(blankDate.body.selectedDate, null);
    assert.equal(blankDate.body.feedAnchorDate, DEFAULT_ANCHOR);
    assert.equal(fetch.state.calls.length, before);
  });

  test('serves archived calendar days and reports future or unsaved dates', async () => {
    const before = fetch.state.calls.length;

    const dated = await client.get('/api/mandi/overview?state=3&date=2026-12-31').expect(200);
    assert.match(dated.headers['cache-control'], /no-store/);
    assert.deepEqual(dated.body.state, { id: 3, name: 'Punjab' });
    assert.equal(dated.body.selectedDate, '2026-12-31');
    assert.equal(dated.body.feedAnchorDate, DEFAULT_ANCHOR);
    assert.deepEqual(dated.body.availableDates, ['2026-12-31', DEFAULT_ANCHOR]);
    assert.equal(dated.body.dataAsOf, '2026-12-31');
    assert.equal(dated.body.fetchedAt, archiveDay.fetchedAt);
    assert.equal(dated.body.stale, false);
    assert.equal(dated.body.partial, false);
    assert.equal(dated.body.refreshing, false);
    assert.equal(dated.body.notice, null);
    assert.equal(dated.body.items.length, 25);
    assert.ok(dated.body.items.every((item) => (
      item.status === 'ok' && item.price.date === '2026-12-31' && item.arrival === null
    )));
    assert.equal(
      dated.body.items.find((item) => item.id === 'wheat').price.modal,
      priceFor('wheat') - 100,
    );

    const explicit = await client.get(`/api/mandi/overview?state=3&date=${DEFAULT_ANCHOR}`).expect(200);
    assert.equal(explicit.body.selectedDate, DEFAULT_ANCHOR);
    assert.equal(explicit.body.stale, false);
    assert.equal(explicit.body.notice, null);
    assert.equal(
      explicit.body.items.find((item) => item.id === 'wheat').price.modal,
      priceFor('wheat'),
    );

    const future = await client.get('/api/mandi/overview?state=0&date=2027-01-02').expect(400);
    assert.equal(future.body.error.code, 'MANDI_DATE_AFTER_FEED');
    assert.ok(future.body.error.message.includes('up to 2027-01-01'));
    assert.equal(future.body.error.fields.date, 'Choose a date on or before 2027-01-01.');

    const unsaved = await client.get('/api/mandi/overview?state=0&date=2026-12-30').expect(404);
    assert.equal(unsaved.body.error.code, 'MANDI_DATE_NOT_ARCHIVED');
    assert.ok(unsaved.body.error.message.includes('2026-12-30'));
    assert.ok(unsaved.body.error.message.includes("data.gov.in publishes only the current day's prices"));

    assert.equal(fetch.state.calls.length, before);
  });

  test('maps upstream rate limits and key rejection to 503 responses', async () => {
    clock.now = new Date(clock.now.getTime() + 31 * DAY_MS);
    const startCalls = fetch.state.calls.length;
    fetch.state.handler = async () => jsonResponse({ error: 'slow down' }, {
      status: 429,
      headers: { 'retry-after': '120' },
    });

    const busy = await client.get('/api/mandi/overview').expect(503);
    assert.equal(busy.body.error.code, 'MANDI_BUSY');
    assert.ok(busy.body.error.message.includes('about 2 minutes'));
    assert.equal(JSON.stringify(busy.body).includes(API_KEY), false);
    assert.equal(fetch.state.calls.length, startCalls + 1);

    clock.now = new Date(clock.now.getTime() + 121 * 1000);
    fetch.state.handler = async () => jsonResponse({ error: 'Key not authorised' }, { status: 403 });
    const rejected = await client.get('/api/mandi/overview').expect(503);
    assert.equal(rejected.body.error.code, 'MANDI_KEY_INVALID');
    assert.ok(rejected.body.error.message.includes('DATA_GOV_API_KEY'));
    assert.equal(JSON.stringify(rejected.body).includes(API_KEY), false);
    assert.equal(fetch.state.calls.length, startCalls + 2);

    clock.now = new Date(clock.now.getTime() + 61 * 1000);
    fetch.state.handler = async () => jsonResponse({ error: 'down' }, { status: 503 });
    const down = await client.get('/api/mandi/overview').expect(503);
    assert.equal(down.body.error.code, 'MANDI_UNAVAILABLE');
    assert.equal(JSON.stringify(down.body).includes(API_KEY), false);
    assert.equal(fetch.state.calls.length, startCalls + 3);
  });
});
