import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  ANON_CSRF_TTL_MS,
  issueAnonymousCsrfToken,
  verifyAnonymousCsrfToken,
} from '../src/middleware/csrf.js';
import { createBudgetMiddleware } from '../src/middleware/budget.js';
import { createConcurrencyGate } from '../src/middleware/concurrency.js';
import { createUsageService } from '../src/services/usage.js';
import {
  TEST_PASSWORD,
  cleanupTestUsers,
  createClient,
  createHarness,
  makeImage,
  uniquePrefix,
} from './helpers.js';

describe('CropVeda AI API — account security and abuse controls', () => {
  let harness;
  let prefix;
  let googleProfile = null;
  let passwordClient;
  let exportAnalysisId;

  before(async () => {
    prefix = uniquePrefix();
    harness = await createHarness({
      env: { GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com' },
      verifyGoogle: async () => {
        if (!googleProfile) throw new Error('No Google profile configured for this test.');
        return googleProfile;
      },
    });
  });

  after(async () => {
    if (harness) {
      await harness.db.query('DELETE FROM usage_counters WHERE bucket LIKE $1', [`%${prefix}%`]).catch(() => {});
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('stateless anonymous CSRF tokens reject tampering and expiry', () => {
    const secret = 'test-secret-for-anonymous-csrf-tokens';
    const now = 1_700_000_000_000;
    const token = issueAnonymousCsrfToken(secret, { now });
    assert.equal(verifyAnonymousCsrfToken(secret, token, { now }), true);
    assert.equal(verifyAnonymousCsrfToken(secret, token, { now: now + ANON_CSRF_TTL_MS - 1 }), true);
    assert.equal(verifyAnonymousCsrfToken(secret, token, { now: now + ANON_CSRF_TTL_MS + 1 }), false);
    assert.equal(verifyAnonymousCsrfToken('another-secret', token, { now }), false);
    assert.equal(verifyAnonymousCsrfToken(secret, `${token}tampered`, { now }), false);
    const parts = token.split('.');
    const tamperedExpiry = [parts[0], String(Number(parts[1]) + 1), parts[2], parts[3]].join('.');
    assert.equal(verifyAnonymousCsrfToken(secret, tamperedExpiry, { now }), false);
    assert.equal(verifyAnonymousCsrfToken(secret, 'not-a-token', { now }), false);
  });

  test('password change verifies the current password, rotates CSRF and signs out other sessions', async () => {
    const email = `${prefix}-pw@cropveda.test`;
    passwordClient = createClient(harness.app);
    await passwordClient.bootstrap();
    const registered = await passwordClient
      .post('/api/auth/register', { fullName: 'Password Tester', email, password: TEST_PASSWORD })
      .expect(201);
    assert.equal(registered.body.user.hasPassword, true);
    passwordClient.setCsrf(registered.body.csrfToken);

    const otherSession = createClient(harness.app);
    await otherSession.bootstrap();
    const login = await otherSession.post('/api/auth/login', { email, password: TEST_PASSWORD }).expect(200);
    otherSession.setCsrf(login.body.csrfToken);
    await otherSession.get('/api/analyses').expect(200);

    const wrong = await passwordClient
      .post('/api/me/password', { currentPassword: 'WrongPass9999', newPassword: 'HarvestField2026' })
      .expect(401);
    assert.equal(wrong.body.error.code, 'INVALID_CURRENT_PASSWORD');

    const weak = await passwordClient
      .post('/api/me/password', { currentPassword: TEST_PASSWORD, newPassword: 'short' })
      .expect(400);
    assert.equal(weak.body.error.code, 'VALIDATION_ERROR');
    assert.ok(weak.body.error.fields.newPassword);

    const changed = await passwordClient
      .post('/api/me/password', { currentPassword: TEST_PASSWORD, newPassword: 'HarvestField2026' })
      .expect(200);
    assert.equal(changed.body.success, true);
    assert.ok(changed.body.csrfToken.length >= 32);
    assert.notEqual(changed.body.csrfToken, registered.body.csrfToken);
    passwordClient.setCsrf(changed.body.csrfToken);

    const revoked = await otherSession.get('/api/analyses').expect(401);
    assert.equal(revoked.body.error.code, 'UNAUTHENTICATED');

    const oldLogin = createClient(harness.app);
    await oldLogin.bootstrap();
    const denied = await oldLogin.post('/api/auth/login', { email, password: TEST_PASSWORD }).expect(401);
    assert.equal(denied.body.error.code, 'INVALID_CREDENTIALS');

    const newLogin = createClient(harness.app);
    await newLogin.bootstrap();
    await newLogin.post('/api/auth/login', { email, password: 'HarvestField2026' }).expect(200);

    // A Google-only account has no password to change.
    googleProfile = { sub: `${prefix}-sub-pwtest`, email: `${prefix}-google-pw@cropveda.test`, name: 'Google PW', picture: null };
    const googleClient = createClient(harness.app);
    await googleClient.bootstrap();
    const googleSession = await googleClient.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(200);
    googleClient.setCsrf(googleSession.body.csrfToken);
    const noPassword = await googleClient
      .post('/api/me/password', { currentPassword: 'anything', newPassword: 'HarvestField2026' })
      .expect(409);
    assert.equal(noPassword.body.error.code, 'PASSWORD_NOT_SET');
  });

  test('data export returns the signed-in user data without secrets', async () => {
    const uploaded = await passwordClient.upload('/api/analyses', await makeImage(), 'export.jpg', 'image/jpeg').expect(201);
    exportAnalysisId = uploaded.body.analysis.id;

    const exported = await passwordClient.get('/api/me/export').expect(200);
    assert.equal(exported.headers['cache-control'], 'no-store');
    assert.match(exported.headers['content-disposition'], /attachment; filename="cropveda-my-data.json"/);
    assert.equal(exported.body.account.email, `${prefix}-pw@cropveda.test`);
    assert.equal(exported.body.analyses.length, 1);
    assert.equal(exported.body.analyses[0].id, exportAnalysisId);
    assert.equal(exported.body.analyses[0].soil.result.soilType, 'Black Soil');
    assert.ok(Array.isArray(exported.body.plantScans));
    assert.ok(Array.isArray(exported.body.weatherHistory));
    const serialized = JSON.stringify(exported.body);
    assert.equal(serialized.includes('password_hash'), false);
    assert.equal(serialized.includes('passwordHash'), false);
    assert.equal(serialized.includes('google_sub'), false);
    assert.equal(serialized.includes('googleSub'), false);

    const anonymous = createClient(harness.app);
    await anonymous.bootstrap();
    const denied = await anonymous.get('/api/me/export').expect(401);
    assert.equal(denied.body.error.code, 'UNAUTHENTICATED');
  });

  test('account deletion requires confirmation + password and cascades data and cache', async () => {
    const email = `${prefix}-del@cropveda.test`;
    const client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client
      .post('/api/auth/register', { fullName: 'Delete Tester', email, password: TEST_PASSWORD })
      .expect(201);
    client.setCsrf(registered.body.csrfToken);
    const uploaded = await client.upload('/api/analyses', await makeImage(), 'delete-me.jpg', 'image/jpeg').expect(201);
    const analysisId = uploaded.body.analysis.id;
    const cacheDir = path.join(harness.tmpDir, 'cache', 'analyses', analysisId);
    await fsp.stat(cacheDir);

    const badConfirm = await client.delete('/api/me', { confirm: 'yes' }).expect(400);
    assert.equal(badConfirm.body.error.code, 'VALIDATION_ERROR');

    const noPassword = await client.delete('/api/me', { confirm: 'DELETE' }).expect(400);
    assert.equal(noPassword.body.error.code, 'PASSWORD_REQUIRED');

    const wrongPassword = await client.delete('/api/me', { confirm: 'DELETE', password: 'WrongPass9999' }).expect(401);
    assert.equal(wrongPassword.body.error.code, 'INVALID_PASSWORD');

    const deleted = await client.delete('/api/me', { confirm: 'DELETE', password: TEST_PASSWORD }).expect(200);
    assert.deepEqual(deleted.body, { success: true });

    const userRows = await harness.db.query('SELECT COUNT(*)::int AS total FROM users WHERE email = $1', [email]);
    assert.equal(userRows.rows[0].total, 0);
    const analysisRows = await harness.db.query('SELECT COUNT(*)::int AS total FROM analyses WHERE id = $1', [analysisId]);
    assert.equal(analysisRows.rows[0].total, 0);
    await assert.rejects(fsp.stat(cacheDir));

    const after = await client.get('/api/auth/session').expect(200);
    assert.equal(after.body.user, null);

    // Google-only accounts have no password, so the typed confirmation is enough.
    googleProfile = { sub: `${prefix}-sub-del`, email: `${prefix}-google-del@cropveda.test`, name: 'Google Delete', picture: null };
    const googleClient = createClient(harness.app);
    await googleClient.bootstrap();
    const googleSession = await googleClient.post('/api/auth/google', { credential: 'valid-google-credential-token' }).expect(200);
    googleClient.setCsrf(googleSession.body.csrfToken);
    const googleDeleted = await googleClient.delete('/api/me', { confirm: 'DELETE' }).expect(200);
    assert.deepEqual(googleDeleted.body, { success: true });
    const googleRows = await harness.db.query('SELECT COUNT(*)::int AS total FROM users WHERE email = $1', [googleProfile.email]);
    assert.equal(googleRows.rows[0].total, 0);
  });

  test('usage counters enforce daily limits and budget middleware rolls back user counts', async () => {
    const usage = createUsageService({ db: harness.db, logger: harness.logger });
    const unitBucket = `security-test:${prefix}:unit`;
    try {
      assert.deepEqual(await usage.increment(unitBucket, 2), { allowed: true, count: 1, degraded: false });
      assert.deepEqual(await usage.increment(unitBucket, 2), { allowed: true, count: 2, degraded: false });
      assert.deepEqual(await usage.increment(unitBucket, 2), { allowed: false, count: 2, degraded: false });
      assert.equal(await usage.peek(unitBucket), 2);
      await usage.decrement(unitBucket, 0);
      assert.equal(await usage.peek(unitBucket), 1);
      await usage.reset(unitBucket);
      assert.equal(await usage.peek(unitBucket), 0);

      const scope = `sec_${prefix}`;
      const userId = '11111111-1111-4111-8111-111111111111';
      const middleware = createBudgetMiddleware({
        usage,
        config: { budgets: { [scope]: { userPerDay: 2, globalPerDay: 1 } } },
        scope,
        logger: harness.logger,
      });
      const run = (req) => new Promise((resolve) => middleware(req, {}, (error) => resolve(error)));
      const first = await run({ session: { userId } });
      assert.equal(first, undefined);
      const second = await run({ session: { userId } });
      assert.ok(second);
      assert.equal(second.code, 'DAILY_LIMIT_REACHED');
      assert.equal(second.status, 429);
      const userCount = await usage.peek(`${scope}:user:${userId}`);
      const globalCount = await usage.peek(`${scope}:global`);
      assert.equal(userCount, 1);
      assert.equal(globalCount, 1);
    } finally {
      await harness.db.query('DELETE FROM usage_counters WHERE bucket LIKE $1', [`%${prefix}%`]).catch(() => {});
    }
  });

  test('concurrency gate fails fast with 503 SERVER_BUSY and releases on finish', () => {
    const gate = createConcurrencyGate({ max: 1 });
    const res = new EventEmitter();
    const headers = {};
    res.setHeader = (name, value) => {
      headers[name.toLowerCase()] = value;
    };
    const calls = [];
    const next = (error) => calls.push(error);
    gate({}, res, next);
    assert.equal(calls.length, 1);
    assert.equal(calls[0], undefined);

    gate({}, res, next);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].code, 'SERVER_BUSY');
    assert.equal(calls[1].status, 503);
    assert.equal(headers['retry-after'], '5');

    res.emit('finish');
    gate({}, res, next);
    assert.equal(calls.length, 3);
    assert.equal(calls[2], undefined);
  });
});
