import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ArtifactCache, ARTIFACT_FILES } from '../src/services/artifactCache.js';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

describe('ArtifactCache', () => {
  let tmpDir;
  let now;
  let cache;

  beforeEach(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'cropveda-cache-test-'));
    now = 1_000_000;
    cache = new ArtifactCache({
      rootDir: path.join(tmpDir, 'cache'),
      ttlMs: 60_000,
      cleanupIntervalMs: 3_600_000,
      now: () => now,
    });
    await cache.init();
  });

  afterEach(async () => {
    cache.stop();
    await fsp.rm(tmpDir, { recursive: true, force: true });
  });

  test('init wipes stale files from previous runs', async () => {
    const staleDir = path.join(tmpDir, 'cache', 'analyses', ID_A);
    await fsp.mkdir(staleDir, { recursive: true });
    await fsp.writeFile(path.join(staleDir, 'soil.jpg'), 'old');
    cache.stop();
    cache = new ArtifactCache({ rootDir: path.join(tmpDir, 'cache'), ttlMs: 60_000, now: () => now });
    await cache.init();
    await assert.rejects(fsp.stat(staleDir));
  });

  test('rejects ids that are not UUIDs', async () => {
    await assert.rejects(cache.ensureDir('../escape'));
    assert.throws(() => cache.getPath('not-a-uuid', 'image'));
    await assert.rejects(cache.remove('..'));
  });

  test('ensureDir creates a private directory and tracks the TTL', async () => {
    const dir = await cache.ensureDir(ID_A);
    const stat = await fsp.stat(dir);
    assert.equal(stat.isDirectory(), true);
    const status = cache.status(ID_A);
    assert.equal(status.remainingSeconds, 60);
    assert.equal(status.expiresAt, new Date(now + 60_000).toISOString());
    assert.deepEqual(status.artifacts, { image: false, gradcam: false, shap: false, report: false });
  });

  test('reports files that exist and expires them after the TTL', async () => {
    const dir = await cache.ensureDir(ID_A);
    await fsp.writeFile(path.join(dir, ARTIFACT_FILES.image), 'jpg');
    await fsp.writeFile(path.join(dir, ARTIFACT_FILES.gradcam), 'cam');

    assert.equal(cache.exists(ID_A, 'image'), true);
    assert.equal(cache.exists(ID_A, 'gradcam'), true);
    assert.equal(cache.exists(ID_A, 'shap'), false);
    assert.equal(cache.getPath(ID_A, 'image'), path.join(dir, 'soil.jpg'));
    assert.equal(cache.getPath(ID_A, 'report'), null);

    now += 60_000;
    assert.equal(cache.exists(ID_A, 'image'), false);
    assert.equal(cache.getPath(ID_A, 'gradcam'), null);
    const status = cache.status(ID_A);
    assert.equal(status.remainingSeconds, 0);
    assert.equal(status.expiresAt, null);
    assert.equal(status.artifacts.image, false);
    // The expired directory is removed on access.
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(cache.entries.has(ID_A), false);
  });

  test('touch slides the TTL forward but never revives an expired entry', async () => {
    await cache.ensureDir(ID_A);
    now += 30_000;
    assert.equal(await cache.touch(ID_A), true);
    assert.equal(cache.status(ID_A).remainingSeconds, 60);

    // Original expiry (60s) has passed, but the slid expiry (90s) has not.
    now += 40_000;
    assert.equal(cache.status(ID_A).remainingSeconds, 20);
    assert.equal(await cache.touch(ID_A), true);

    now += 61_000;
    assert.equal(await cache.touch(ID_A), false);
    assert.equal(cache.entries.has(ID_A), false);
  });

  test('an expired entry is never revived: ensureDir clears its old files first', async () => {
    const dir = await cache.ensureDir(ID_A);
    await fsp.writeFile(path.join(dir, ARTIFACT_FILES.gradcam), 'stale-cam');
    now += 60_001;

    const freshDir = await cache.ensureDir(ID_A);
    assert.equal(freshDir, dir);
    await assert.rejects(fsp.stat(path.join(dir, 'gradcam.jpg')));
    assert.equal(cache.status(ID_A).remainingSeconds, 60);
  });

  test('touch on an unknown id returns false without creating a directory', async () => {
    assert.equal(await cache.touch(ID_B), false);
    await assert.rejects(fsp.stat(path.join(tmpDir, 'cache', 'analyses', ID_B)));
  });

  test('remove and removeFile clean up files', async () => {
    const dir = await cache.ensureDir(ID_A);
    await fsp.writeFile(path.join(dir, 'soil.jpg'), 'jpg');
    await fsp.writeFile(path.join(dir, 'shap.png'), 'png');

    await cache.removeFile(ID_A, 'shap');
    await assert.rejects(fsp.stat(path.join(dir, 'shap.png')));
    assert.equal(cache.exists(ID_A, 'image'), true);

    // removeFile works even for an analysis with no cache entry.
    await cache.removeFile(ID_B, 'shap');

    await cache.remove(ID_A);
    assert.equal(cache.entries.has(ID_A), false);
    await assert.rejects(fsp.stat(dir));
  });

  test('leaf photos use their own filename and report status without changing soil artifact keys', async () => {
    assert.equal(ARTIFACT_FILES.leaf, 'leaf.jpg');
    const dir = await cache.ensureDir(ID_A);
    await fsp.writeFile(path.join(dir, ARTIFACT_FILES.leaf), 'leaf-jpg');

    assert.equal(cache.getPath(ID_A, 'leaf'), path.join(dir, 'leaf.jpg'));
    assert.equal(cache.exists(ID_A, 'leaf'), true);
    assert.equal(cache.exists(ID_A, 'image'), false);
    const leaf = cache.fileStatus(ID_A, 'leaf');
    assert.deepEqual(leaf, {
      available: true,
      expiresAt: new Date(now + 60_000).toISOString(),
      remainingSeconds: 60,
    });
    assert.deepEqual(Object.keys(cache.status(ID_A).artifacts), ['image', 'gradcam', 'shap', 'report']);
    assert.equal(cache.status(ID_A).artifacts.image, false);

    now += 60_000;
    const expired = cache.fileStatus(ID_A, 'leaf');
    assert.equal(expired.available, false);
    assert.equal(expired.expiresAt, null);
    assert.equal(expired.remainingSeconds, 0);
    assert.equal(cache.getPath(ID_A, 'leaf'), null);
  });

  test('cleanupExpired drops expired entries and orphan directories only', async () => {
    const dirA = await cache.ensureDir(ID_A);
    await fsp.writeFile(path.join(dirA, 'soil.jpg'), 'jpg');

    now += 20_000;
    const dirB = await cache.ensureDir(ID_B);

    // Orphan directory with no in-memory entry.
    const orphan = path.join(tmpDir, 'cache', 'analyses', '33333333-3333-4333-8333-333333333333');
    await fsp.mkdir(orphan, { recursive: true });
    await fsp.writeFile(path.join(orphan, 'soil.jpg'), 'orphan');

    now += 41_000; // A expired at +60s; B expires at +80s.
    const removed = await cache.cleanupExpired();
    assert.equal(removed, 2);
    assert.equal(cache.entries.has(ID_A), false);
    assert.equal(cache.entries.has(ID_B), true);
    await assert.rejects(fsp.stat(dirA));
    await assert.rejects(fsp.stat(orphan));
    assert.equal((await fsp.stat(dirB)).isDirectory(), true);
  });
});
