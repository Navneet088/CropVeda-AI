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

const CROP_INPUTS = {
  nitrogen: 90,
  phosphorus: 42,
  potassium: 43,
  temperature: 26,
  humidity: 80,
  ph: 6.5,
  rainfall: 200,
};

const FERTILIZER_INPUTS = {
  soilType: 'Loamy',
  soilPh: 6.5,
  moisture: 45,
  organicCarbon: 0.7,
  electricalConductivity: 1.2,
  nitrogen: 90,
  phosphorus: 42,
  potassium: 43,
  temperature: 26,
  humidity: 80,
  rainfall: 200,
  cropType: 'Cotton',
  growthStage: 'Flowering',
  season: 'Kharif',
  irrigationType: 'Drip',
  previousCrop: 'Maize',
  region: 'West',
  fertilizerUsedLastSeason: 120,
  yieldLastSeason: 24,
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('CropVeda AI API', () => {
  let harness;
  let prefix;
  let emailA;
  let emailB;
  let clientA;
  let clientB;
  let clientC;
  let analysisId;
  let draftId;
  let cacheDir;

  before(async () => {
    harness = await createHarness();
    prefix = uniquePrefix();
    emailA = `${prefix}-a@cropveda.test`;
    emailB = `${prefix}-b@cropveda.test`;
    cacheDir = path.join(harness.tmpDir, 'cache', 'analyses');
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('health, meta and API 404', async () => {
    const client = createClient(harness.app);
    const healthRes = await client.get('/api/health').expect(200);
    assert.deepEqual(healthRes.body, { ok: true });
    const csp = healthRes.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /media-src 'self' data: blob:/);
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-eval/);

    const meta = await client.get('/api/meta').expect(200);
    assert.equal(meta.body.soilClasses.length, 5);
    assert.ok(meta.body.soilClasses.includes('Black Soil'));
    assert.equal(meta.body.fertilizerClasses.length, 7);
    assert.equal(meta.body.categoricalOptions.cropType.length, 7);
    assert.equal(meta.body.fertilizerFeatureKeys.length, 19);
    assert.ok(meta.body.voiceLanguages.includes('hi-IN'));
    assert.equal(meta.body.aiProvider, undefined);
    assert.equal(meta.body.googleSignInEnabled, false);
    assert.equal(meta.body.weatherEnabled, false);
    assert.equal(meta.body.mandiEnabled, false);

    const missing = await client.get('/api/does-not-exist').expect(404);
    assert.equal(missing.body.error.code, 'NOT_FOUND');
    assert.ok(missing.body.error.requestId);
  });

  test('anonymous session hands out a CSRF token and runtime config', async () => {
    clientA = createClient(harness.app);
    const res = await clientA.bootstrap();
    assert.equal(res.body.user, null);
    assert.ok(typeof res.body.csrfToken === 'string' && res.body.csrfToken.length >= 32);
    assert.equal(res.body.googleClientId, null);
    assert.deepEqual(res.body.config, { artifactTtlMinutes: 30, maxUploadBytes: 5 * 1024 * 1024, weatherEnabled: false, mandiEnabled: false });
    assert.match(res.headers['cache-control'], /no-store/);
    // Signed-out visitors get a stateless signed CSRF token and no session cookie/row.
    assert.equal(res.headers['set-cookie'], undefined);
    const sessions = await harness.db.query(
      "SELECT COUNT(*)::int AS total FROM user_sessions WHERE sess->>'csrfToken' = $1",
      [res.body.csrfToken],
    );
    assert.equal(sessions.rows[0].total, 0);

    clientC = createClient(harness.app);
    await clientC.bootstrap();
    assert.notEqual(clientC.csrf, clientA.csrf);
  });

  test('CSRF and origin checks block unsafe requests', async () => {
    const payload = { fullName: 'Asha Patil', email: emailA, password: TEST_PASSWORD };

    const noToken = await clientA.agent.post('/api/auth/register').send(payload).expect(403);
    assert.equal(noToken.body.error.code, 'CSRF_TOKEN_INVALID');

    const wrongToken = await clientA.agent.post('/api/auth/register').set('X-CSRF-Token', 'wrong-token').send(payload).expect(403);
    assert.equal(wrongToken.body.error.code, 'CSRF_TOKEN_INVALID');

    const badOrigin = await clientA.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', clientA.csrf)
      .set('Origin', 'https://evil.example')
      .send(payload)
      .expect(403);
    assert.equal(badOrigin.body.error.code, 'ORIGIN_NOT_ALLOWED');

    const crossSite = await clientA.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', clientA.csrf)
      .set('Sec-Fetch-Site', 'cross-site')
      .send(payload)
      .expect(403);
    assert.equal(crossSite.body.error.code, 'ORIGIN_NOT_ALLOWED');

    // Safe requests still work.
    await clientA.get('/api/auth/session').expect(200);
  });

  test('registration validates input and reports field errors', async () => {
    const res = await clientA
      .post('/api/auth/register', { fullName: 'A', email: 'not-an-email', password: 'short' })
      .expect(400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(res.body.error.fields.fullName);
    assert.ok(res.body.error.fields.email);
    assert.ok(res.body.error.fields.password);

    const common = await clientA
      .post('/api/auth/register', { fullName: 'Asha Patil', email: emailA, password: 'password1234' })
      .expect(400);
    assert.match(common.body.error.fields.password, /less common/i);

    const extra = await clientA
      .post('/api/auth/register', { fullName: 'Asha Patil', email: emailA, password: TEST_PASSWORD, role: 'admin' })
      .expect(400);
    assert.equal(extra.body.error.code, 'VALIDATION_ERROR');
  });

  test('registration creates the account, hashes the password and starts a session', async () => {
    const before = clientA.csrf;
    const res = await clientA
      .post('/api/auth/register', { fullName: '  Asha Patil  ', email: emailA.toUpperCase(), password: TEST_PASSWORD })
      .expect(201);

    assert.ok(UUID_PATTERN.test(res.body.user.id));
    assert.equal(res.body.user.email, emailA);
    assert.equal(res.body.user.fullName, 'Asha Patil');
    assert.equal(res.body.user.preferredLanguage, 'en-IN');
    assert.deepEqual(res.body.user.farmContext, {});
    assert.equal(res.body.user.passwordHash, undefined);
    assert.equal(res.body.user.password_hash, undefined);
    assert.ok(!JSON.stringify(res.body).includes(TEST_PASSWORD));
    assert.notEqual(res.body.csrfToken, before);
    assert.ok(res.body.csrfToken.length >= 32);

    const cookie = res.headers['set-cookie'].join(';');
    assert.match(cookie, /cropveda\.sid=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\//);
    assert.doesNotMatch(cookie, /Secure/i);

    clientA.setCsrf(res.body.csrfToken);

    const stored = await harness.db.query('SELECT password_hash, email FROM users WHERE email = $1', [emailA]);
    assert.equal(stored.rows[0].email, emailA);
    assert.match(stored.rows[0].password_hash, /^\$argon2id\$/);
    assert.ok(!stored.rows[0].password_hash.includes(TEST_PASSWORD));

    const session = await clientA.get('/api/auth/session').expect(200);
    assert.equal(session.body.user.email, emailA);
    assert.equal(session.body.csrfToken, res.body.csrfToken);
  });

  test('duplicate email is rejected and a second account can register', async () => {
    clientB = createClient(harness.app);
    await clientB.bootstrap();

    const duplicate = await clientB
      .post('/api/auth/register', { fullName: 'Another Asha', email: emailA, password: TEST_PASSWORD })
      .expect(409);
    assert.equal(duplicate.body.error.code, 'EMAIL_IN_USE');
    // Still anonymous after a failed registration.
    const stillAnon = await clientB.get('/api/auth/session').expect(200);
    assert.equal(stillAnon.body.user, null);
    const sessions = await harness.db.query(
      "SELECT COUNT(*)::int AS total FROM user_sessions WHERE sess->>'userId' IS NOT NULL AND sess->>'userId' IN (SELECT id::text FROM users WHERE email = $1)",
      [emailB],
    );
    assert.equal(sessions.rows[0].total, 0);

    const second = await clientB
      .post('/api/auth/register', { fullName: 'Bala Rao', email: emailB, password: TEST_PASSWORD })
      .expect(201);
    assert.equal(second.body.user.email, emailB);
    clientB.setCsrf(second.body.csrfToken);
  });

  test('profile updates validate fields and persist the farmer context', async () => {
    const invalid = await clientA.patch('/api/me', { preferredLanguage: 'xx-XX' }).expect(400);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
    assert.ok(invalid.body.error.fields.preferredLanguage);

    const empty = await clientA.patch('/api/me', {}).expect(400);
    assert.ok(empty.body.error.fields._form);

    const updated = await clientA
      .patch('/api/me', {
        fullName: 'Asha R. Patil',
        farmName: 'Shivneri Farm',
        location: 'Nashik, Maharashtra',
        preferredLanguage: 'hi-IN',
      })
      .expect(200);
    assert.equal(updated.body.user.fullName, 'Asha R. Patil');
    assert.equal(updated.body.user.farmName, 'Shivneri Farm');
    assert.equal(updated.body.user.location, 'Nashik, Maharashtra');
    assert.equal(updated.body.user.preferredLanguage, 'hi-IN');

    const session = await clientA.get('/api/auth/session').expect(200);
    assert.equal(session.body.user.farmName, 'Shivneri Farm');

    const anonymous = await clientC.patch('/api/me', { fullName: 'No One' }).expect(401);
    assert.equal(anonymous.body.error.code, 'UNAUTHENTICATED');
  });

  test('analysis routes require a signed-in user', async () => {
    for (const request of [
      () => clientC.get('/api/analyses'),
      () => clientC.get('/api/analyses/active'),
      () => clientC.get(`/api/analyses/${crypto.randomUUID()}`),
    ]) {
      const res = await request().expect(401);
      assert.equal(res.body.error.code, 'UNAUTHENTICATED');
    }
    const post = await clientC.post('/api/analyses/crop', {}).expect(401);
    assert.equal(post.body.error.code, 'UNAUTHENTICATED');
  });

  test('upload validation rejects missing, oversized, non-image and tiny files', async () => {
    const noFile = await clientA.post('/api/analyses', {}).expect(400);
    assert.equal(noFile.body.error.code, 'IMAGE_REQUIRED');
    assert.ok(noFile.body.error.fields.image);

    const wrongField = await clientA.agent
      .post('/api/analyses')
      .set('X-CSRF-Token', clientA.csrf)
      .attach('photo', await makeImage(), { filename: 'soil.jpg', contentType: 'image/jpeg' })
      .expect(400);
    assert.equal(wrongField.body.error.code, 'UNEXPECTED_UPLOAD');

    const notImage = await clientA
      .upload('/api/analyses', Buffer.from('this is not a photo'), 'fake.jpg', 'image/jpeg')
      .expect(415);
    assert.equal(notImage.body.error.code, 'UNSUPPORTED_IMAGE');

    const gif = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#553322' } }).gif().toBuffer();
    const unsupported = await clientA.upload('/api/analyses', gif, 'soil.gif', 'image/gif').expect(415);
    assert.equal(unsupported.body.error.code, 'UNSUPPORTED_IMAGE');

    const tiny = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#553322' } }).png().toBuffer();
    const tooSmall = await clientA.upload('/api/analyses', tiny, 'tiny.png', 'image/png').expect(400);
    assert.equal(tooSmall.body.error.code, 'IMAGE_TOO_SMALL');

    const oversized = Buffer.alloc(5 * 1024 * 1024 + 128, 1);
    const tooBig = await clientA.upload('/api/analyses', oversized, 'big.jpg', 'image/jpeg').expect(413);
    assert.equal(tooBig.body.error.code, 'PAYLOAD_TOO_LARGE');

    const count = await harness.db.query('SELECT COUNT(*)::int AS total FROM analyses WHERE user_id = $1', [
      (await harness.db.query('SELECT id FROM users WHERE email = $1', [emailA])).rows[0].id,
    ]);
    assert.equal(count.rows[0].total, 0);
  });

  test('uploading a soil photo runs the soil model, stores results only, and keeps images in the cache', async () => {
    const bigPng = await sharp({
      create: { width: 2000, height: 1400, channels: 3, background: { r: 110, g: 82, b: 58 } },
    }).png().toBuffer();

    const res = await clientA.upload('/api/analyses', bigPng, 'field.png', 'image/png').expect(201);
    const analysis = res.body.analysis;
    analysisId = analysis.id;

    assert.ok(UUID_PATTERN.test(analysisId));
    assert.equal(analysis.status, 'draft');
    assert.deepEqual(analysis.progress, { soil: true, crop: false, fertilizer: false });
    assert.equal(analysis.crop, null);
    assert.equal(analysis.fertilizer, null);
    assert.equal(analysis.health, null);
    assert.equal(analysis.completedAt, null);

    assert.equal(analysis.soil.result.soilType, 'Black Soil');
    assert.equal(analysis.soil.result.confidence, 0.82);
    assert.equal(analysis.soil.result.classId, 0);
    assert.equal(analysis.soil.result.probabilities.length, 5);
    assert.equal(analysis.soil.explanation.title, 'soil field note');
    assert.equal(analysis.soil.explanation.source, 'rules');
    assert.deepEqual(analysis.soil.artifacts, { image: true, gradcam: true });
    assert.equal(analysis.artifacts.image, true);
    assert.equal(analysis.artifacts.gradcam, true);
    assert.equal(analysis.artifacts.shap, false);
    assert.equal(analysis.artifacts.report, false);
    assert.ok(analysis.artifacts.remainingSeconds > 1700);
    assert.ok(analysis.artifacts.remainingSeconds <= 1800);

    // The response carries scores, never image bytes or server paths.
    const serialized = JSON.stringify(res.body);
    assert.equal(serialized.includes(harness.tmpDir), false);
    assert.equal(serialized.includes('soil.jpg'), false);
    assert.equal(serialized.includes('gradcam.jpg'), false);
    assert.equal(/data:image|base64/.test(serialized), false);

    // AI context is built from analysis data only, never farmer PII.
    const call = harness.ai.calls.at(-1);
    assert.equal(call.stage, 'soil');
    const contextJson = JSON.stringify(call.context);
    assert.equal(contextJson.includes(emailA), false);
    assert.equal(contextJson.includes('Asha'), false);
    assert.equal(contextJson.includes('Nashik'), false);
    assert.equal(contextJson.includes('Shivneri'), false);

    // Database row: no image columns and no binary content in JSONB.
    const columns = await harness.db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'analyses' ORDER BY ordinal_position",
    );
    const columnNames = columns.rows.map((row) => row.column_name);
    assert.equal(columnNames.some((name) => /image|photo|blob|bytea|artifact|file/i.test(name)), false);
    const row = await harness.db.query(
      'SELECT soil_result, soil_explanation, pg_column_size(soil_result) AS soil_bytes FROM analyses WHERE id = $1',
      [analysisId],
    );
    assert.equal(row.rows[0].soil_result.soilType, 'Black Soil');
    assert.equal(row.rows[0].soil_result.image, undefined);
    assert.ok(row.rows[0].soil_bytes < 4096);

    // Normalized photo and Grad-CAM live in the cache directory as JPEGs.
    const dir = path.join(cacheDir, analysisId);
    const soilMeta = await sharp(path.join(dir, 'soil.jpg')).metadata();
    assert.equal(soilMeta.format, 'jpeg');
    assert.ok(soilMeta.width <= 1024 && soilMeta.height <= 1024);
    assert.equal(soilMeta.width, 1024);
    assert.equal(soilMeta.height, 717);
    const camMeta = await sharp(path.join(dir, 'gradcam.jpg')).metadata();
    assert.equal(camMeta.format, 'jpeg');
  });

  test('artifacts are served only to their owner with private caching', async () => {
    const image = await clientA.get(`/api/analyses/${analysisId}/artifacts/image`).expect(200);
    assert.match(image.headers['content-type'], /image\/jpeg/);
    assert.match(image.headers['cache-control'], /private/);
    assert.match(image.headers['cache-control'], /no-store/);
    assert.equal(image.headers['content-disposition'], 'inline');
    assert.ok(image.body.length > 100);

    const gradcam = await clientA.get(`/api/analyses/${analysisId}/artifacts/gradcam`).expect(200);
    assert.match(gradcam.headers['content-type'], /image\/jpeg/);

    const notYet = await clientA.get(`/api/analyses/${analysisId}/artifacts/shap`).expect(404);
    assert.equal(notYet.body.error.code, 'ARTIFACT_EXPIRED');

    const unknownKind = await clientA.get(`/api/analyses/${analysisId}/artifacts/secret`).expect(404);
    assert.equal(unknownKind.body.error.code, 'ARTIFACT_NOT_FOUND');

    const otherUser = await clientB.get(`/api/analyses/${analysisId}/artifacts/image`).expect(404);
    assert.equal(otherUser.body.error.code, 'ANALYSIS_NOT_FOUND');
    const otherUserDetail = await clientB.get(`/api/analyses/${analysisId}`).expect(404);
    assert.equal(otherUserDetail.body.error.code, 'ANALYSIS_NOT_FOUND');
    const otherUserDelete = await clientB.delete(`/api/analyses/${analysisId}`).expect(404);
    assert.equal(otherUserDelete.body.error.code, 'ANALYSIS_NOT_FOUND');

    const anonymous = await clientC.get(`/api/analyses/${analysisId}/artifacts/image`).expect(401);
    assert.equal(anonymous.body.error.code, 'UNAUTHENTICATED');

    const badId = await clientA.get('/api/analyses/not-a-uuid').expect(404);
    assert.equal(badId.body.error.code, 'ANALYSIS_NOT_FOUND');

    const bActive = await clientB.get('/api/analyses/active').expect(200);
    assert.equal(bActive.body.analysis, null);
    const bList = await clientB.get('/api/analyses').expect(200);
    assert.equal(bList.body.total, 0);
    assert.deepEqual(bList.body.items, []);
  });

  test('crop step validates the seven readings and returns the top five crops', async () => {
    const missing = await clientA.post(`/api/analyses/${analysisId}/crop`, { nitrogen: 90 }).expect(400);
    assert.equal(missing.body.error.code, 'VALIDATION_ERROR');
    assert.ok(missing.body.error.fields.phosphorus);
    assert.ok(missing.body.error.fields.rainfall);

    const outOfRange = await clientA.post(`/api/analyses/${analysisId}/crop`, { ...CROP_INPUTS, ph: 15, humidity: 130 }).expect(400);
    assert.ok(outOfRange.body.error.fields.ph);
    assert.ok(outOfRange.body.error.fields.humidity);

    const res = await clientA.post(`/api/analyses/${analysisId}/crop`, CROP_INPUTS).expect(200);
    const analysis = res.body.analysis;
    assert.deepEqual(analysis.crop.inputs, CROP_INPUTS);
    assert.equal(analysis.crop.result.recommendedCrop, 'cotton');
    assert.equal(analysis.crop.result.recommendedCropLabel, 'Cotton');
    assert.equal(analysis.crop.result.confidence, 0.71);
    assert.equal(analysis.crop.result.topCrops.length, 5);
    assert.deepEqual(
      analysis.crop.result.topCrops.map((item) => item.crop),
      ['cotton', 'maize', 'rice', 'mungbean', 'blackgram'],
    );
    assert.deepEqual(
      analysis.crop.result.topCrops.map((item) => item.label),
      ['Cotton', 'Maize', 'Rice', 'Mung Bean', 'Black Gram'],
    );
    assert.equal(analysis.crop.explanation.title, 'crop field note');
    assert.deepEqual(analysis.progress, { soil: true, crop: true, fertilizer: false });
    assert.equal(analysis.status, 'draft');
    assert.deepEqual(harness.ml.state.lastCropInputs, CROP_INPUTS);

    const cropCall = harness.ai.calls.at(-1);
    assert.equal(cropCall.stage, 'crop');
    assert.equal(cropCall.context.topCrops.length, 5);
    assert.equal(cropCall.context.soilType, 'Black Soil');
    assert.equal(JSON.stringify(cropCall.context).includes(emailA), false);

    const userRow = await harness.db.query('SELECT farm_context FROM users WHERE email = $1', [emailA]);
    assert.deepEqual(userRow.rows[0].farm_context.cropInputs, CROP_INPUTS);
  });

  test('fertilizer step requires the crop step first', async () => {
    const res = await clientA.upload('/api/analyses', await makeImage(), 'second.jpg', 'image/jpeg').expect(201);
    draftId = res.body.analysis.id;
    assert.notEqual(draftId, analysisId);
    assert.deepEqual(res.body.analysis.progress, { soil: true, crop: false, fertilizer: false });

    const blocked = await clientA.post(`/api/analyses/${draftId}/fertilizer`, FERTILIZER_INPUTS).expect(409);
    assert.equal(blocked.body.error.code, 'CROP_STEP_REQUIRED');

    const explanationBlocked = await clientA.post(`/api/analyses/${draftId}/explanation/crop`).expect(409);
    assert.equal(explanationBlocked.body.error.code, 'STAGE_NOT_READY');
  });

  test('fertilizer step computes fertilizer, health check and SHAP output', async () => {
    const invalid = await clientA.post(`/api/analyses/${analysisId}/fertilizer`, { ...FERTILIZER_INPUTS, cropType: 'Millet', soilPh: 20 }).expect(400);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
    assert.ok(invalid.body.error.fields.cropType);
    assert.ok(invalid.body.error.fields.soilPh);

    const countBefore = harness.ai.calls.filter((call) => call.stage === 'fertilizer').length;
    const res = await clientA.post(`/api/analyses/${analysisId}/fertilizer`, FERTILIZER_INPUTS).expect(200);
    const analysis = res.body.analysis;

    assert.equal(analysis.status, 'complete');
    assert.ok(analysis.completedAt);
    assert.deepEqual(analysis.progress, { soil: true, crop: true, fertilizer: true });
    assert.deepEqual(analysis.fertilizer.inputs, FERTILIZER_INPUTS);
    assert.equal(analysis.fertilizer.result.fertilizer, 'DAP');
    assert.equal(analysis.fertilizer.result.confidence, 0.66);
    assert.equal(analysis.fertilizer.result.topFertilizers.length, 7);
    assert.equal(analysis.fertilizer.result.topFeatures.length, 3);
    assert.deepEqual(analysis.fertilizer.result.topFeatures[0], { feature: 'soilPh', shapValue: 0.42 });
    assert.deepEqual(analysis.fertilizer.artifacts, { shap: true });
    assert.equal(analysis.artifacts.shap, true);
    assert.equal(analysis.artifacts.gradcam, true);

    const health = analysis.fertilizer.result.health;
    assert.deepEqual(health, analysis.health);
    assert.equal(health.score, 79.29);
    assert.equal(health.status, 'Good');
    assert.deepEqual(health.deficiencies.map((item) => item.label), ['Nitrogen', 'Potassium']);
    assert.equal(health.parameters.nitrogen.status, 'Low');
    assert.equal(health.parameters.phosphorus.status, 'High');
    assert.equal(health.parameters.potassium.status, 'Low');
    assert.equal(health.parameters.ph.status, 'Optimal');
    assert.equal(health.parameters.organicCarbon.status, 'Medium');
    assert.equal(health.parameters.organicCarbon.score, 75);
    assert.equal(health.parameters.moisture.status, 'Optimal');
    assert.equal(health.parameters.electricalConductivity.status, 'Normal');
    assert.equal(health.deficiencies[0].advice.length > 10, true);

    const features = harness.ml.state.lastFertilizerFeatures;
    assert.equal(features.length, 19);
    assert.equal(features[0], 'Loamy');
    assert.equal(features[1], 6.5);
    assert.equal(features[4], 1.2);
    assert.equal(features[11], 'Cotton');
    assert.equal(features[16], 'West');
    assert.equal(features[18], 24);

    assert.equal(harness.ai.calls.filter((call) => call.stage === 'fertilizer').length, countBefore + 1);
    const fertilizerCall = harness.ai.calls.at(-1);
    assert.equal(fertilizerCall.context.health.score, 79.29);
    assert.equal(fertilizerCall.context.recommendedCrop, 'Cotton');
    const contextJson = JSON.stringify(fertilizerCall.context);
    assert.equal(contextJson.includes(emailA), false);
    assert.equal(contextJson.includes('Shivneri'), false);

    const shap = await clientA.get(`/api/analyses/${analysisId}/artifacts/shap`).expect(200);
    assert.match(shap.headers['content-type'], /image\/png/);
    const shapMeta = await sharp(shap.body).metadata();
    assert.equal(shapMeta.format, 'png');

    const userRow = await harness.db.query('SELECT farm_context FROM users WHERE email = $1', [emailA]);
    assert.deepEqual(userRow.rows[0].farm_context.fertilizerInputs, FERTILIZER_INPUTS);

    const row = await harness.db.query('SELECT health_score, health_status, status FROM analyses WHERE id = $1', [analysisId]);
    assert.equal(Number(row.rows[0].health_score), 79.29);
    assert.equal(row.rows[0].health_status, 'Good');
    assert.equal(row.rows[0].status, 'complete');
  });

  test('history and active test queries return the right summaries', async () => {
    const list = await clientA.get('/api/analyses').expect(200);
    assert.equal(list.body.page, 1);
    assert.equal(list.body.limit, 10);
    assert.equal(list.body.total, 2);
    assert.equal(list.body.totalPages, 1);
    assert.equal(list.body.items.length, 2);
    assert.equal(list.body.items[0].id, draftId);
    assert.equal(list.body.items[0].status, 'draft');
    assert.equal(list.body.items[0].recommendedCropLabel, null);
    assert.equal(list.body.items[0].hasCrop, false);

    const complete = list.body.items[1];
    assert.equal(complete.id, analysisId);
    assert.equal(complete.status, 'complete');
    assert.equal(complete.soilType, 'Black Soil');
    assert.equal(complete.soilConfidence, 0.82);
    assert.equal(complete.recommendedCrop, 'cotton');
    assert.equal(complete.recommendedCropLabel, 'Cotton');
    assert.equal(complete.recommendedFertilizer, 'DAP');
    assert.equal(complete.healthScore, 79.29);
    assert.equal(complete.healthStatus, 'Good');
    assert.equal(complete.hasCrop, true);
    assert.equal(complete.hasFertilizer, true);

    const paged = await clientA.get('/api/analyses?page=2&limit=1').expect(200);
    assert.equal(paged.body.total, 2);
    assert.equal(paged.body.totalPages, 2);
    assert.equal(paged.body.items.length, 1);
    assert.equal(paged.body.items[0].id, analysisId);

    const badPage = await clientA.get('/api/analyses?page=0&limit=100').expect(400);
    assert.equal(badPage.body.error.code, 'VALIDATION_ERROR');

    const active = await clientA.get('/api/analyses/active').expect(200);
    assert.equal(active.body.analysis.id, draftId);
    assert.equal(active.body.analysis.soil.result.soilType, 'Black Soil');
  });

  test('explanations can be regenerated per stage', async () => {
    const before = harness.ai.calls.length;
    const res = await clientA.post(`/api/analyses/${analysisId}/explanation/soil`).expect(200);
    assert.equal(harness.ai.calls.length, before + 1);
    assert.equal(harness.ai.calls.at(-1).stage, 'soil');
    assert.equal(res.body.analysis.soil.explanation.title, 'soil field note');
    assert.equal(res.body.analysis.soil.result.soilType, 'Black Soil');

    const crop = await clientA.post(`/api/analyses/${analysisId}/explanation/crop`).expect(200);
    assert.equal(crop.body.analysis.crop.explanation.title, 'crop field note');
    const fert = await clientA.post(`/api/analyses/${analysisId}/explanation/fertilizer`).expect(200);
    assert.equal(fert.body.analysis.fertilizer.explanation.title, 'fertilizer field note');

    const unknown = await clientA.post(`/api/analyses/${analysisId}/explanation/weather`).expect(404);
    assert.equal(unknown.body.error.code, 'STAGE_NOT_FOUND');

    const otherUser = await clientB.post(`/api/analyses/${analysisId}/explanation/soil`).expect(404);
    assert.equal(otherUser.body.error.code, 'ANALYSIS_NOT_FOUND');
  });

  test('PDF report is generated only for complete tests and reflects the farmer profile', async () => {
    const incomplete = await clientA.post(`/api/analyses/${draftId}/report`).expect(409);
    assert.equal(incomplete.body.error.code, 'ANALYSIS_INCOMPLETE');

    const report = await clientA.binaryPost(`/api/analyses/${analysisId}/report`).expect(200);
    assert.match(report.headers['content-type'], /application\/pdf/);
    assert.match(report.headers['content-disposition'], /attachment; filename="cropveda-report-/);
    assert.match(report.headers['cache-control'], /private/);
    assert.ok(Buffer.isBuffer(report.body));
    assert.equal(report.body.subarray(0, 8).toString(), '%PDF-1.4');

    const data = harness.ml.state.lastReport;
    assert.equal(data.farmer_name, 'Asha R. Patil');
    assert.equal(data.farm_name, 'Shivneri Farm');
    assert.equal(data.location, 'Nashik, Maharashtra');
    assert.equal(data.crop_n, 90);
    assert.equal(data.soil_analysis.soil_type, 'Black Soil');
    assert.equal(data.soil_analysis.confidence, 0.82);
    assert.ok(data.soil_analysis.explanation_image.endsWith('gradcam.jpg'));
    assert.equal(data.crop_recommendation.crop, 'Cotton');
    assert.equal(data.fertilizer_recommendation.fertilizer, 'DAP');
    assert.ok(data.fertilizer_recommendation.shap_image.endsWith('shap.png'));
    assert.equal(data.soil_health.score, 79.29);
    assert.equal(data.soil_health.status, 'Good');
    assert.deepEqual(data.soil_health.deficiencies, ['Nitrogen', 'Potassium']);
    assert.equal(data.soil_health.parameters.organic_carbon.value, 0.7);
    assert.equal(data.soil_health.parameters.electrical_conductivity.status, 'Normal');

    const detail = await clientA.get(`/api/analyses/${analysisId}`).expect(200);
    assert.equal(detail.body.analysis.artifacts.report, true);

    const otherUser = await clientB.post(`/api/analyses/${analysisId}/report`).expect(404);
    assert.equal(otherUser.body.error.code, 'ANALYSIS_NOT_FOUND');
  });

  test('voice summary returns audio and respects language choice', async () => {
    const incomplete = await clientA.post(`/api/analyses/${draftId}/voice`, { language: 'hi-IN' }).expect(409);
    assert.equal(incomplete.body.error.code, 'ANALYSIS_INCOMPLETE');

    const badLanguage = await clientA.post(`/api/analyses/${analysisId}/voice`, { language: 'xx-XX' }).expect(400);
    assert.ok(badLanguage.body.error.fields.language);

    const tamil = await clientA.post(`/api/analyses/${analysisId}/voice`, { language: 'ta-IN' }).expect(200);
    assert.equal(tamil.body.mimeType, 'audio/wav');
    assert.equal(tamil.body.language, 'ta-IN');
    assert.equal(Buffer.from(tamil.body.audio, 'base64').toString(), 'RIFF-test-wav');
    assert.equal(harness.ml.state.lastVoice.language, 'ta-IN');
    assert.match(harness.ml.state.lastVoice.text, /Soil type is Black Soil, with 82\.00 percent confidence/);
    assert.match(harness.ml.state.lastVoice.text, /top recommended crop is Cotton/);
    assert.match(harness.ml.state.lastVoice.text, /recommended fertilizer is DAP, with 66\.00 percent confidence/);
    assert.match(harness.ml.state.lastVoice.text, /soil health score is 79\.29 out of 100, rated Good/);
    assert.match(harness.ml.state.lastVoice.text, /Parameters needing attention: Nitrogen, Potassium/);
    assert.match(tamil.body.translatedText, /^\[ta-IN\] CropVeda AI field summary\./);

    // Without an explicit language, the saved profile preference (hi-IN) is used.
    const fromProfile = await clientA.post(`/api/analyses/${analysisId}/voice`, {}).expect(200);
    assert.equal(fromProfile.body.language, 'hi-IN');
    assert.equal(harness.ml.state.lastVoice.language, 'hi-IN');

    const otherUser = await clientB.post(`/api/analyses/${analysisId}/voice`, { language: 'hi-IN' }).expect(404);
    assert.equal(otherUser.body.error.code, 'ANALYSIS_NOT_FOUND');
  });

  test('re-running the crop step resets the fertilizer stage and clears stale artifacts', async () => {
    const updatedInputs = { ...CROP_INPUTS, nitrogen: 140, rainfall: 260 };
    const res = await clientA.post(`/api/analyses/${analysisId}/crop`, updatedInputs).expect(200);
    const analysis = res.body.analysis;

    assert.deepEqual(analysis.crop.inputs, updatedInputs);
    assert.equal(analysis.progress.fertilizer, false);
    assert.equal(analysis.fertilizer, null);
    assert.equal(analysis.health, null);
    assert.equal(analysis.status, 'draft');
    assert.equal(analysis.completedAt, null);
    assert.equal(analysis.soil.result.soilType, 'Black Soil');
    assert.equal(analysis.artifacts.shap, false);
    assert.equal(analysis.artifacts.report, false);
    assert.equal(analysis.artifacts.gradcam, true);
    assert.equal(analysis.artifacts.image, true);

    const dir = path.join(cacheDir, analysisId);
    await assert.rejects(fsp.stat(path.join(dir, 'shap.png')));
    await assert.rejects(fsp.stat(path.join(dir, 'report.pdf')));
    await fsp.stat(path.join(dir, 'soil.jpg'));
    await fsp.stat(path.join(dir, 'gradcam.jpg'));

    const staleShap = await clientA.get(`/api/analyses/${analysisId}/artifacts/shap`).expect(404);
    assert.equal(staleShap.body.error.code, 'ARTIFACT_EXPIRED');

    const fert = await clientA.post(`/api/analyses/${analysisId}/fertilizer`, FERTILIZER_INPUTS).expect(200);
    assert.equal(fert.body.analysis.status, 'complete');
    assert.equal(fert.body.analysis.artifacts.shap, true);
    assert.equal(fert.body.analysis.artifacts.report, false);
    await fsp.stat(path.join(dir, 'shap.png'));

    // The regenerated PDF is built fresh and can be downloaded again.
    const report = await clientA.binaryPost(`/api/analyses/${analysisId}/report`).expect(200);
    assert.equal(report.body.subarray(0, 5).toString(), '%PDF-');
    const detail = await clientA.get(`/api/analyses/${analysisId}`).expect(200);
    assert.equal(detail.body.analysis.artifacts.report, true);
  });

  test('deleting a test removes its record, cache directory and history entry', async () => {
    const otherUser = await clientB.delete(`/api/analyses/${draftId}`).expect(404);
    assert.equal(otherUser.body.error.code, 'ANALYSIS_NOT_FOUND');

    const removedDraft = await clientA.delete(`/api/analyses/${draftId}`).expect(200);
    assert.deepEqual(removedDraft.body, { success: true });
    const goneDraft = await clientA.get(`/api/analyses/${draftId}`).expect(404);
    assert.equal(goneDraft.body.error.code, 'ANALYSIS_NOT_FOUND');
    await assert.rejects(fsp.stat(path.join(cacheDir, draftId)));

    // The remaining test is now the active one even though it is not the newest.
    const active = await clientA.get('/api/analyses/active').expect(200);
    assert.equal(active.body.analysis.id, analysisId);
    assert.equal(active.body.analysis.status, 'complete');

    const removed = await clientA.delete(`/api/analyses/${analysisId}`).expect(200);
    assert.deepEqual(removed.body, { success: true });
    await assert.rejects(fsp.stat(path.join(cacheDir, analysisId)));
    const doubleDelete = await clientA.delete(`/api/analyses/${analysisId}`).expect(404);
    assert.equal(doubleDelete.body.error.code, 'ANALYSIS_NOT_FOUND');

    const list = await clientA.get('/api/analyses').expect(200);
    assert.equal(list.body.total, 0);
    assert.equal(list.body.totalPages, 0);
    const emptyActive = await clientA.get('/api/analyses/active').expect(200);
    assert.equal(emptyActive.body.analysis, null);
  });

  test('logout destroys the session and login rotates the CSRF token', async () => {
    const logout = await clientA.post('/api/auth/logout').expect(200);
    assert.deepEqual(logout.body, { success: true });

    const afterLogout = await clientA.get('/api/auth/session').expect(200);
    assert.equal(afterLogout.body.user, null);
    const blocked = await clientA.get('/api/analyses').expect(401);
    assert.equal(blocked.body.error.code, 'UNAUTHENTICATED');

    const clientE = createClient(harness.app);
    const boot = await clientE.bootstrap();

    const wrong = await clientE.post('/api/auth/login', { email: emailA, password: 'WrongPass9999' }).expect(401);
    assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
    const unknown = await clientE.post('/api/auth/login', { email: `${prefix}-nobody@cropveda.test`, password: TEST_PASSWORD }).expect(401);
    assert.equal(unknown.body.error.code, 'INVALID_CREDENTIALS');
    // The error message does not reveal whether the email exists.
    assert.equal(wrong.body.error.message, unknown.body.error.message);

    const login = await clientE.post('/api/auth/login', { email: emailA.toUpperCase(), password: TEST_PASSWORD }).expect(200);
    assert.equal(login.body.user.email, emailA);
    assert.equal(login.body.user.fullName, 'Asha R. Patil');
    assert.notEqual(login.body.csrfToken, boot.body.csrfToken);
    assert.ok(!JSON.stringify(login.body).includes(TEST_PASSWORD));
    clientE.setCsrf(login.body.csrfToken);

    const session = await clientE.get('/api/auth/session').expect(200);
    assert.equal(session.body.user.email, emailA);
    const list = await clientE.get('/api/analyses').expect(200);
    assert.equal(list.body.total, 0);

    // The old CSRF token from before login is no longer accepted.
    const stale = await clientE.agent
      .patch('/api/me')
      .set('X-CSRF-Token', boot.body.csrfToken)
      .send({ fullName: 'Should Fail' })
      .expect(403);
    assert.equal(stale.body.error.code, 'CSRF_TOKEN_INVALID');
  });
});

describe('CropVeda AI API — Google sign-in', () => {
  let harness;
  let prefix;
  let nextProfile;
  const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

  before(async () => {
    harness = await createHarness({
      env: { GOOGLE_CLIENT_ID: CLIENT_ID },
      verifyGoogle: async (credential, clientId) => {
        assert.equal(clientId, CLIENT_ID);
        if (credential.startsWith('bad-credential')) {
          throw new AppError(401, 'GOOGLE_TOKEN_INVALID', 'Google sign-in could not be verified. Please try again.');
        }
        if (!nextProfile) throw new AppError(401, 'GOOGLE_TOKEN_INVALID', 'Google sign-in could not be verified.');
        return nextProfile;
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

  test('session advertises the configured Google client id', async () => {
    const client = createClient(harness.app);
    const res = await client.bootstrap();
    assert.equal(res.body.googleClientId, CLIENT_ID);
    const meta = await client.get('/api/meta').expect(200);
    assert.equal(meta.body.googleSignInEnabled, true);
  });

  test('Google sign-in creates a passwordless account and reuses it on the next visit', async () => {
    const email = `${prefix}-google@cropveda.test`;
    nextProfile = { sub: `${prefix}-sub-1`, email, name: 'Gopal Rao', picture: 'https://lh3.googleusercontent.com/a/test' };

    const client = createClient(harness.app);
    await client.bootstrap();
    const first = await client.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(200);
    assert.ok(UUID_PATTERN.test(first.body.user.id));
    assert.equal(first.body.user.email, email);
    assert.equal(first.body.user.fullName, 'Gopal Rao');
    assert.equal(first.body.user.avatarUrl, nextProfile.picture);
    assert.equal(first.body.user.googleSub, undefined);
    assert.equal(first.body.user.passwordHash, undefined);
    client.setCsrf(first.body.csrfToken);

    const session = await client.get('/api/auth/session').expect(200);
    assert.equal(session.body.user.email, email);
    const patch = await client.patch('/api/me', { farmName: 'Rao Farms' }).expect(200);
    assert.equal(patch.body.user.farmName, 'Rao Farms');

    const row = await harness.db.query('SELECT password_hash, google_sub FROM users WHERE email = $1', [email]);
    assert.equal(row.rows[0].password_hash, null);
    assert.equal(row.rows[0].google_sub, nextProfile.sub);

    // Second sign-in on a new browser resolves the same account.
    const again = createClient(harness.app);
    await again.bootstrap();
    const second = await again.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(200);
    assert.equal(second.body.user.id, first.body.user.id);

    // Password login cannot work for a Google-only account.
    const pw = createClient(harness.app);
    await pw.bootstrap();
    const denied = await pw.post('/api/auth/login', { email, password: TEST_PASSWORD }).expect(401);
    assert.equal(denied.body.error.code, 'INVALID_CREDENTIALS');
  });

  test('Google sign-in never auto-links an existing password account; linking needs the signed-in session', async () => {
    const email = `${prefix}-link@cropveda.test`;
    const pw = createClient(harness.app);
    await pw.bootstrap();
    const registered = await pw
      .post('/api/auth/register', { fullName: 'Linked Farmer', email, password: TEST_PASSWORD })
      .expect(201);
    const userId = registered.body.user.id;
    pw.setCsrf(registered.body.csrfToken);
    assert.equal(registered.body.user.hasPassword, true);
    assert.equal(registered.body.user.googleLinked, false);

    nextProfile = { sub: `${prefix}-sub-link`, email, name: 'Linked Farmer', picture: 'https://lh3.googleusercontent.com/a/linked' };
    // Unauthenticated Google sign-in must not attach to the existing password account.
    const google = createClient(harness.app);
    await google.bootstrap();
    const refused = await google.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(409);
    assert.equal(refused.body.error.code, 'GOOGLE_LINK_REQUIRED');
    const beforeLink = await harness.db.query('SELECT google_sub FROM users WHERE id = $1', [userId]);
    assert.equal(beforeLink.rows[0].google_sub, null);

    // A Google email that differs from the signed-in account is rejected.
    nextProfile = { sub: `${prefix}-sub-link`, email: `${prefix}-other@cropveda.test`, name: 'Other', picture: null };
    const mismatch = await pw.post('/api/me/link-google', { credential: 'valid-google-credential-token' }).expect(409);
    assert.equal(mismatch.body.error.code, 'GOOGLE_EMAIL_MISMATCH');

    // The owner of the signed-in account can link their matching Google identity.
    nextProfile = { sub: `${prefix}-sub-link`, email, name: 'Linked Farmer', picture: 'https://lh3.googleusercontent.com/a/linked' };
    const linked = await pw.post('/api/me/link-google', { credential: 'valid-google-credential-token' }).expect(200);
    assert.equal(linked.body.user.id, userId);
    assert.equal(linked.body.user.googleLinked, true);
    assert.equal(linked.body.user.avatarUrl, nextProfile.picture);

    // Now Google sign-in resolves that same account by subject.
    const again = createClient(harness.app);
    await again.bootstrap();
    const signed = await again.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(200);
    assert.equal(signed.body.user.id, userId);

    // A different Google subject on the already-linked email is refused.
    nextProfile = { sub: `${prefix}-sub-other`, email, name: 'Impostor', picture: null };
    const other = createClient(harness.app);
    await other.bootstrap();
    const conflict = await other.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(409);
    assert.equal(conflict.body.error.code, 'ACCOUNT_CONFLICT');

    // Unlinking is allowed because a password still exists.
    const unlinked = await pw.delete('/api/me/link-google').expect(200);
    assert.equal(unlinked.body.user.googleLinked, false);
    assert.equal(unlinked.body.user.hasPassword, true);

    // A passwordless Google-only account cannot remove its only sign-in method.
    const googleOnlyEmail = `${prefix}-only@cropveda.test`;
    nextProfile = { sub: `${prefix}-sub-only`, email: googleOnlyEmail, name: 'Only Google', picture: null };
    const only = createClient(harness.app);
    await only.bootstrap();
    const created = await only.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(200);
    only.setCsrf(created.body.csrfToken);
    assert.equal(created.body.user.hasPassword, false);
    const lastMethod = await only.delete('/api/me/link-google').expect(409);
    assert.equal(lastMethod.body.error.code, 'LAST_SIGN_IN_METHOD');
  });

  test('bad Google credentials and missing credentials are rejected', async () => {
    const client = createClient(harness.app);
    await client.bootstrap();

    const bad = await client.post('/api/auth/google', { credential: 'bad-credential-1234567890' }).expect(401);
    assert.equal(bad.body.error.code, 'GOOGLE_TOKEN_INVALID');

    const missing = await client.post('/api/auth/google', { credential: 'short' }).expect(400);
    assert.equal(missing.body.error.code, 'VALIDATION_ERROR');
    assert.ok(missing.body.error.fields.credential);

    const anonymous = await client.get('/api/auth/session').expect(200);
    assert.equal(anonymous.body.user, null);
  });
});

describe('CropVeda AI API — guards and limits', () => {
  let harness;
  let prefix;

  before(async () => {
    harness = await createHarness({ mutateConfig: (config) => {
      config.trustProxy = 1;
      config.rateLimits = {
        ...config.rateLimits,
        auth: { windowMs: 60_000, limit: 2 },
        analysis: { windowMs: 60_000, limit: 2 },
      };
    } });
    prefix = uniquePrefix();
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  // Each test uses its own client IP so the IP-keyed auth limiter buckets do
  // not bleed into the next test.
  const sendAs = (client, ip, method, path, token) => {
    const test = client.agent[method](path).set('X-Forwarded-For', ip);
    if (token) test.set('X-CSRF-Token', token);
    return test;
  };

  test('auth rate limit returns 429 with the standard error shape', async () => {
    const client = createClient(harness.app);
    await client.bootstrap();
    const ip = '198.51.100.11';
    const body = { email: `${prefix}-none@cropveda.test`, password: 'SomePassword123' };
    const login = () => sendAs(client, ip, 'post', '/api/auth/login', client.csrf).send(body);

    const first = await login().expect(401);
    assert.equal(first.body.error.code, 'INVALID_CREDENTIALS');
    const second = await login().expect(401);
    assert.equal(second.body.error.code, 'INVALID_CREDENTIALS');
    const third = await login().expect(429);
    assert.equal(third.body.error.code, 'RATE_LIMITED');
    assert.match(third.body.error.message, /Too many requests/);
    assert.ok(third.headers['ratelimit'] !== undefined || third.headers['ratelimit-policy'] !== undefined);
  });

  test('unconfigured Google sign-in returns 503', async () => {
    const client = createClient(harness.app);
    await client.bootstrap();
    const res = await sendAs(client, '198.51.100.12', 'post', '/api/auth/google', client.csrf)
      .send({ credential: 'x'.repeat(40) })
      .expect(503);
    assert.equal(res.body.error.code, 'GOOGLE_UNAVAILABLE');
  });

  test('analysis rate limit is keyed per signed-in user', async () => {
    const client = createClient(harness.app);
    await client.bootstrap();
    const ip = '198.51.100.13';
    const res = await sendAs(client, ip, 'post', '/api/auth/register', client.csrf)
      .send({ fullName: 'Limit Tester', email: `${prefix}-limit@cropveda.test`, password: TEST_PASSWORD })
      .expect(201);
    client.setCsrf(res.body.csrfToken);

    const target = `/api/analyses/${crypto.randomUUID()}/crop`;
    const payload = { nitrogen: 'bad', phosphorus: 'bad', potassium: 'bad', temperature: 'bad', humidity: 'bad', ph: 'bad', rainfall: 'bad' };
    const first = await sendAs(client, ip, 'post', target, client.csrf).send(payload).expect(400);
    assert.equal(first.body.error.code, 'VALIDATION_ERROR');
    const second = await sendAs(client, ip, 'post', target, client.csrf).send(payload).expect(400);
    assert.equal(second.body.error.code, 'VALIDATION_ERROR');
    const third = await sendAs(client, ip, 'post', target, client.csrf).send(payload).expect(429);
    assert.equal(third.body.error.code, 'RATE_LIMITED');
  });

  test('health reports 503 when the ML sidecar is down', async () => {
    const down = await createHarness({ ml: createFakeMl({ healthy: false }) });
    try {
      const res = await createClient(down.app).get('/api/health').expect(503);
      assert.deepEqual(res.body, { ok: false });
    } finally {
      await down.cleanup();
    }
  });
});
