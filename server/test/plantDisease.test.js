import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { AppError } from '../src/errors.js';
import {
  TEST_PASSWORD,
  cleanupTestUsers,
  createClient,
  createFakeMl,
  createHarness,
  makeImage,
  uniquePrefix,
} from './helpers.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function registerClient(app, { fullName, email }) {
  const client = createClient(app);
  await client.bootstrap();
  const res = await client.post('/api/auth/register', { fullName, email, password: TEST_PASSWORD }).expect(201);
  client.setCsrf(res.body.csrfToken);
  return { client, user: res.body.user };
}

describe('Plant Disease API', () => {
  let harness;
  let prefix;
  let emailA;
  let emailB;
  let clientA;
  let clientB;
  let clientC;
  let cacheDir;
  let scanId;

  before(async () => {
    harness = await createHarness();
    prefix = uniquePrefix();
    emailA = `${prefix}-pa@cropveda.test`;
    emailB = `${prefix}-pb@cropveda.test`;
    cacheDir = path.join(harness.tmpDir, 'cache', 'analyses');
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('plant routes require a signed-in user', async () => {
    clientC = createClient(harness.app);
    await clientC.bootstrap();
    const scanPath = `/api/plant-disease/scans/${crypto.randomUUID()}`;
    for (const request of [
      () => clientC.get('/api/plant-disease/scans'),
      () => clientC.get(scanPath),
      () => clientC.get(`${scanPath}/photo`),
      () => clientC.post('/api/plant-disease', {}),
      () => clientC.post(`${scanPath}/explanation`, {}),
      () => clientC.delete(scanPath),
    ]) {
      const res = await request().expect(401);
      assert.equal(res.body.error.code, 'UNAUTHENTICATED');
    }
  });

  test('two accounts can register for plant scan tests', async () => {
    const a = await registerClient(harness.app, { fullName: 'Asha Patil', email: emailA });
    clientA = a.client;
    const profile = await clientA
      .patch('/api/me', { farmName: 'Leaf Farm', location: 'Pune, Maharashtra' })
      .expect(200);
    assert.equal(profile.body.user.farmName, 'Leaf Farm');

    const b = await registerClient(harness.app, { fullName: 'Bala Rao', email: emailB });
    clientB = b.client;
  });

  test('leaf upload validation rejects missing, wrong-field, non-image, tiny and oversized files', async () => {
    const noFile = await clientA.post('/api/plant-disease', {}).expect(400);
    assert.equal(noFile.body.error.code, 'IMAGE_REQUIRED');
    assert.ok(noFile.body.error.fields.image);

    const wrongField = await clientA.agent
      .post('/api/plant-disease')
      .set('X-CSRF-Token', clientA.csrf)
      .attach('photo', await makeImage(), { filename: 'leaf.jpg', contentType: 'image/jpeg' })
      .expect(400);
    assert.equal(wrongField.body.error.code, 'UNEXPECTED_UPLOAD');

    const notImage = await clientA
      .upload('/api/plant-disease', Buffer.from('this is not a leaf photo'), 'leaf.jpg', 'image/jpeg')
      .expect(415);
    assert.equal(notImage.body.error.code, 'UNSUPPORTED_IMAGE');

    const gif = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#3f6b3a' } }).gif().toBuffer();
    const unsupported = await clientA.upload('/api/plant-disease', gif, 'leaf.gif', 'image/gif').expect(415);
    assert.equal(unsupported.body.error.code, 'UNSUPPORTED_IMAGE');

    const tiny = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#3f6b3a' } }).png().toBuffer();
    const tooSmall = await clientA.upload('/api/plant-disease', tiny, 'tiny.png', 'image/png').expect(400);
    assert.equal(tooSmall.body.error.code, 'IMAGE_TOO_SMALL');

    const oversized = Buffer.alloc(5 * 1024 * 1024 + 128, 1);
    const tooBig = await clientA.upload('/api/plant-disease', oversized, 'big.jpg', 'image/jpeg').expect(413);
    assert.equal(tooBig.body.error.code, 'PAYLOAD_TOO_LARGE');

    const userId = (await harness.db.query('SELECT id FROM users WHERE email = $1', [emailA])).rows[0].id;
    const count = await harness.db.query('SELECT COUNT(*)::int AS total FROM plant_disease_scans WHERE user_id = $1', [userId]);
    assert.equal(count.rows[0].total, 0);
    assert.equal(harness.ml.calls.plantDisease, 0);
    assert.deepEqual(await fsp.readdir(cacheDir), []);
  });

  test('uploading a leaf runs the plant model, stores results only and keeps the photo in the cache', async () => {
    const bigPng = await sharp({
      create: { width: 2000, height: 1400, channels: 3, background: { r: 74, g: 122, b: 58 } },
    }).png().toBuffer();

    const res = await clientA.upload('/api/plant-disease', bigPng, 'leaf.png', 'image/png').expect(201);
    const scan = res.body.scan;
    scanId = scan.id;

    assert.ok(UUID_PATTERN.test(scanId));
    assert.equal(scan.label, 'Tomato___Early_Blight');
    assert.equal(scan.crop, 'Tomato');
    assert.equal(scan.condition, 'Early Blight');
    assert.equal(scan.healthy, false);
    assert.equal(scan.confidence, 0.912);
    assert.equal(scan.predictions.length, 5);
    assert.deepEqual(scan.predictions[0], {
      label: 'Tomato___Early_Blight',
      crop: 'Tomato',
      condition: 'Early Blight',
      healthy: false,
      probability: 0.912,
    });
    assert.equal(scan.predictions[1].condition, 'Late Blight');

    // The guide is assembled from the bundled knowledge base for all 76 labels.
    assert.equal(scan.guide.conditionType, 'Fungal disease');
    assert.ok(scan.guide.symptoms.length >= 2);
    assert.ok(scan.guide.spread.length > 20);
    assert.ok(scan.guide.management.some((step) => /local agriculture officer/.test(step)));

    assert.equal(scan.explanation.title, 'plant_disease field note');
    assert.equal(scan.explanation.source, 'rules');
    assert.equal(scan.explanation.medicines[0].name, 'Mancozeb 75% WP');
    assert.equal(scan.explanation.medicines[0].howToUse.includes('label'), true);
    assert.equal(scan.photo.available, true);
    assert.ok(scan.photo.remainingSeconds > 1700);
    assert.ok(scan.photo.remainingSeconds <= 1800);
    assert.ok(scan.createdAt);
    assert.ok(scan.updatedAt);

    // The response carries scores, never image bytes, filenames or server paths.
    const serialized = JSON.stringify(res.body);
    assert.equal(serialized.includes(harness.tmpDir), false);
    assert.equal(serialized.includes('leaf.jpg'), false);
    assert.equal(/data:image|base64/.test(serialized), false);

    // AI context is built from model output and the guide only, never farmer PII.
    const call = harness.ai.calls.at(-1);
    assert.equal(call.stage, 'plant_disease');
    assert.equal(call.context.label, 'Tomato___Early_Blight');
    assert.equal(call.context.crop, 'Tomato');
    assert.equal(call.context.healthy, false);
    assert.equal(call.context.guide.conditionType, 'Fungal disease');
    assert.equal(call.context.predictions.length, 5);
    const contextJson = JSON.stringify(call.context);
    assert.equal(contextJson.includes(emailA), false);
    assert.equal(contextJson.includes('Asha'), false);
    assert.equal(contextJson.includes('Leaf Farm'), false);
    assert.equal(contextJson.includes('Pune'), false);
    assert.equal(contextJson.includes('@'), false);

    // Database row: result columns only, no image columns and no binary payloads.
    const columns = await harness.db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'plant_disease_scans' ORDER BY ordinal_position",
    );
    const columnNames = columns.rows.map((row) => row.column_name);
    assert.equal(columnNames.some((name) => /image|photo|blob|bytea|artifact|file/i.test(name)), false);
    const row = await harness.db.query(
      `SELECT label, crop, condition, healthy, confidence, predictions, explanation,
              pg_column_size(predictions) AS predictions_bytes
       FROM plant_disease_scans WHERE id = $1`,
      [scanId],
    );
    assert.equal(row.rows[0].label, 'Tomato___Early_Blight');
    assert.equal(row.rows[0].healthy, false);
    assert.equal(Number(row.rows[0].confidence), 0.912);
    assert.equal(row.rows[0].predictions.length, 5);
    assert.equal(row.rows[0].explanation.title, 'plant_disease field note');
    assert.ok(row.rows[0].predictions_bytes < 4096);

    // Normalized leaf photo lives only in the cache directory as a bounded JPEG.
    const dir = path.join(cacheDir, scanId);
    const leafMeta = await sharp(path.join(dir, 'leaf.jpg')).metadata();
    assert.equal(leafMeta.format, 'jpeg');
    assert.equal(leafMeta.width, 1024);
    assert.equal(leafMeta.height, 717);
    assert.equal(harness.ml.calls.plantDisease, 1);
    assert.equal(harness.ml.state.lastPlantImagePath, path.join(dir, 'leaf.jpg'));
  });

  test('photo and scan data are served only to their owner with private caching', async () => {
    const photo = await clientA.get(`/api/plant-disease/scans/${scanId}/photo`).expect(200);
    assert.match(photo.headers['content-type'], /image\/jpeg/);
    assert.match(photo.headers['cache-control'], /private/);
    assert.match(photo.headers['cache-control'], /no-store/);
    assert.equal(photo.headers['content-disposition'], 'inline');
    assert.ok(photo.body.length > 100);

    const otherPhoto = await clientB.get(`/api/plant-disease/scans/${scanId}/photo`).expect(404);
    assert.equal(otherPhoto.body.error.code, 'SCAN_NOT_FOUND');
    const otherDetail = await clientB.get(`/api/plant-disease/scans/${scanId}`).expect(404);
    assert.equal(otherDetail.body.error.code, 'SCAN_NOT_FOUND');
    const otherExplain = await clientB.post(`/api/plant-disease/scans/${scanId}/explanation`, {}).expect(404);
    assert.equal(otherExplain.body.error.code, 'SCAN_NOT_FOUND');
    const otherDelete = await clientB.delete(`/api/plant-disease/scans/${scanId}`).expect(404);
    assert.equal(otherDelete.body.error.code, 'SCAN_NOT_FOUND');

    const badId = await clientA.get('/api/plant-disease/scans/not-a-uuid').expect(404);
    assert.equal(badId.body.error.code, 'SCAN_NOT_FOUND');
    const missing = await clientA.get(`/api/plant-disease/scans/${crypto.randomUUID()}`).expect(404);
    assert.equal(missing.body.error.code, 'SCAN_NOT_FOUND');

    const bList = await clientB.get('/api/plant-disease/scans').expect(200);
    assert.equal(bList.body.total, 0);
    assert.deepEqual(bList.body.items, []);
  });

  test('scans list, reopen and pagination validation work for the owner', async () => {
    const list = await clientA.get('/api/plant-disease/scans').expect(200);
    assert.match(list.headers['cache-control'], /no-store/);
    assert.equal(list.body.page, 1);
    assert.equal(list.body.limit, 10);
    assert.equal(list.body.total, 1);
    assert.equal(list.body.totalPages, 1);
    assert.equal(list.body.items.length, 1);
    const summary = list.body.items[0];
    assert.deepEqual(Object.keys(summary).sort(), ['condition', 'confidence', 'createdAt', 'crop', 'healthy', 'id', 'label']);
    assert.equal(summary.id, scanId);
    assert.equal(summary.crop, 'Tomato');
    assert.equal(summary.condition, 'Early Blight');
    assert.equal(summary.healthy, false);
    assert.equal(summary.confidence, 0.912);

    const detail = await clientA.get(`/api/plant-disease/scans/${scanId}`).expect(200);
    assert.match(detail.headers['cache-control'], /no-store/);
    assert.equal(detail.body.scan.id, scanId);
    assert.equal(detail.body.scan.photo.available, true);
    assert.equal(detail.body.scan.predictions.length, 5);
    assert.equal(detail.body.scan.guide.conditionType, 'Fungal disease');
    assert.equal(detail.body.scan.explanation.title, 'plant_disease field note');

    const secondPage = await clientA.get('/api/plant-disease/scans?page=2&limit=1').expect(200);
    assert.equal(secondPage.body.total, 1);
    assert.equal(secondPage.body.totalPages, 1);
    assert.deepEqual(secondPage.body.items, []);

    const badLimit = await clientA.get('/api/plant-disease/scans?limit=500').expect(400);
    assert.equal(badLimit.body.error.code, 'VALIDATION_ERROR');
    assert.ok(badLimit.body.error.fields.limit);
    const badPage = await clientA.get('/api/plant-disease/scans?page=0').expect(400);
    assert.equal(badPage.body.error.code, 'VALIDATION_ERROR');
  });

  test('the field note can be rewritten from the saved scan without farmer PII', async () => {
    harness.ai.calls.length = 0;
    const res = await clientA.post(`/api/plant-disease/scans/${scanId}/explanation`, {}).expect(200);
    assert.match(res.headers['cache-control'], /no-store/);
    assert.equal(res.body.scan.id, scanId);
    assert.equal(res.body.scan.explanation.title, 'plant_disease field note');
    assert.equal(harness.ai.calls.length, 1);
    const call = harness.ai.calls[0];
    assert.equal(call.stage, 'plant_disease');
    assert.equal(call.context.label, 'Tomato___Early_Blight');
    assert.equal(call.context.confidence, 0.912);
    assert.equal(call.context.predictions.length, 5);
    assert.equal(call.context.guide.conditionType, 'Fungal disease');
    const contextJson = JSON.stringify(call.context);
    assert.equal(contextJson.includes(emailA), false);
    assert.equal(contextJson.includes('Asha'), false);
    assert.equal(contextJson.includes('Leaf Farm'), false);
    assert.equal(contextJson.includes('Pune'), false);

    const row = await harness.db.query('SELECT explanation FROM plant_disease_scans WHERE id = $1', [scanId]);
    assert.equal(row.rows[0].explanation.title, 'plant_disease field note');
    assert.equal(row.rows[0].explanation.medicines[0].type, 'Fungicide');
  });

  test('an expired leaf photo is reported on the scan and returns PHOTO_EXPIRED', async () => {
    // Simulate TTL cleanup or a server restart, which wipes the runtime cache.
    await harness.cache.remove(scanId);

    const detail = await clientA.get(`/api/plant-disease/scans/${scanId}`).expect(200);
    assert.equal(detail.body.scan.photo.available, false);
    assert.equal(detail.body.scan.photo.expiresAt, null);
    assert.equal(detail.body.scan.photo.remainingSeconds, 0);
    assert.equal(detail.body.scan.condition, 'Early Blight');
    assert.ok(detail.body.scan.guide.symptoms.length >= 2);
    assert.equal(detail.body.scan.explanation.title, 'plant_disease field note');

    const photo = await clientA.get(`/api/plant-disease/scans/${scanId}/photo`).expect(404);
    assert.equal(photo.body.error.code, 'PHOTO_EXPIRED');
  });

  test('deleting a scan removes its record, cache directory and list entry', async () => {
    const second = await clientA.upload('/api/plant-disease', await makeImage(), 'leaf.jpg', 'image/jpeg').expect(201);
    const secondId = second.body.scan.id;
    assert.ok(UUID_PATTERN.test(secondId));
    assert.ok((await fsp.stat(path.join(cacheDir, secondId, 'leaf.jpg'))).isFile());

    const otherDelete = await clientB.delete(`/api/plant-disease/scans/${secondId}`).expect(404);
    assert.equal(otherDelete.body.error.code, 'SCAN_NOT_FOUND');

    const removedSecond = await clientA.delete(`/api/plant-disease/scans/${secondId}`).expect(200);
    assert.deepEqual(removedSecond.body, { success: true });
    await assert.rejects(fsp.stat(path.join(cacheDir, secondId)));
    const gone = await clientA.get(`/api/plant-disease/scans/${secondId}`).expect(404);
    assert.equal(gone.body.error.code, 'SCAN_NOT_FOUND');
    const doubleDelete = await clientA.delete(`/api/plant-disease/scans/${secondId}`).expect(404);
    assert.equal(doubleDelete.body.error.code, 'SCAN_NOT_FOUND');

    const removedFirst = await clientA.delete(`/api/plant-disease/scans/${scanId}`).expect(200);
    assert.deepEqual(removedFirst.body, { success: true });
    await assert.rejects(fsp.stat(path.join(cacheDir, scanId)));

    const list = await clientA.get('/api/plant-disease/scans').expect(200);
    assert.equal(list.body.total, 0);
    assert.equal(list.body.totalPages, 0);
    assert.deepEqual(list.body.items, []);
  });
});

describe('Plant Disease API - unavailable model', () => {
  test('an unavailable plant model returns 503 and leaves no partial scan or cached photo', async () => {
    const ml = createFakeMl();
    const basePlantDisease = ml.plantDisease;
    ml.plantDisease = async (args) => {
      await basePlantDisease(args);
      throw new AppError(503, 'PLANT_MODEL_UNAVAILABLE', 'Plant disease detection is not available on this server right now.');
    };
    const harness = await createHarness({ ml });
    const prefix = uniquePrefix();
    try {
      const { client, user } = await registerClient(harness.app, {
        fullName: 'Model Down',
        email: `${prefix}-down@cropveda.test`,
      });
      const res = await client.upload('/api/plant-disease', await makeImage(), 'leaf.jpg', 'image/jpeg').expect(503);
      assert.equal(res.body.error.code, 'PLANT_MODEL_UNAVAILABLE');

      const count = await harness.db.query(
        'SELECT COUNT(*)::int AS total FROM plant_disease_scans WHERE user_id = $1',
        [user.id],
      );
      assert.equal(count.rows[0].total, 0);
      assert.equal(ml.calls.plantDisease, 1);
      assert.equal(harness.ai.calls.length, 0);
      assert.deepEqual(await fsp.readdir(path.join(harness.tmpDir, 'cache', 'analyses')), []);
      const list = await client.get('/api/plant-disease/scans').expect(200);
      assert.equal(list.body.total, 0);
    } finally {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });
});

describe('Plant Disease API - limits', () => {
  let harness;
  let prefix;

  before(async () => {
    harness = await createHarness({
      mutateConfig: (config) => {
        config.rateLimits = {
          ...config.rateLimits,
          analysis: { windowMs: 60_000, limit: 2 },
          ai: { windowMs: 60_000, limit: 1 },
        };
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

  test('leaf scans use the analysis limiter and AI rewrites use the AI limiter', async () => {
    const { client } = await registerClient(harness.app, {
      fullName: 'Limit Tester',
      email: `${prefix}-limit@cropveda.test`,
    });

    const created = await client.upload('/api/plant-disease', await makeImage(), 'leaf.jpg', 'image/jpeg').expect(201);
    const scanId = created.body.scan.id;

    const second = await client.post('/api/plant-disease', {}).expect(400);
    assert.equal(second.body.error.code, 'IMAGE_REQUIRED');
    const third = await client.post('/api/plant-disease', {}).expect(429);
    assert.equal(third.body.error.code, 'RATE_LIMITED');

    const rewrite = await client.post(`/api/plant-disease/scans/${scanId}/explanation`, {}).expect(200);
    assert.equal(rewrite.body.scan.id, scanId);
    const limitedRewrite = await client.post(`/api/plant-disease/scans/${scanId}/explanation`, {}).expect(429);
    assert.equal(limitedRewrite.body.error.code, 'RATE_LIMITED');
  });
});
