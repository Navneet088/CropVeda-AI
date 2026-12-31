import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ARTIFACT_FILES = {
  image: 'soil.jpg',
  gradcam: 'gradcam.jpg',
  shap: 'shap.png',
  report: 'report.pdf',
  // Leaf photos for plant scans share the same per-id cache directory and TTL
  // but use their own filename so they can never collide with soil photos.
  leaf: 'leaf.jpg',
};

/**
 * Disk-backed cache for per-analysis images and PDFs. Nothing here is ever
 * written to the database. Entries expire after a sliding TTL; the cache root
 * is wiped at boot so stale files never outlive a restart.
 */
export class ArtifactCache {
  constructor({ rootDir, ttlMs, cleanupIntervalMs = 300000, logger, now = () => Date.now() }) {
    this.rootDir = rootDir;
    this.analysesDir = path.join(rootDir, 'analyses');
    this.ttlMs = ttlMs;
    this.cleanupIntervalMs = cleanupIntervalMs;
    this.logger = logger;
    this.now = now;
    this.entries = new Map();
    this.timer = null;
  }

  async init() {
    await fsp.rm(this.rootDir, { recursive: true, force: true, maxRetries: 3 });
    await fsp.mkdir(this.analysesDir, { recursive: true, mode: 0o700 });
    this.timer = setInterval(() => {
      this.cleanupExpired().catch((error) => this.logger?.warn({ err: error.message }, 'artifact cleanup failed'));
    }, this.cleanupIntervalMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  assertId(id) {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
      throw new Error('Invalid analysis id for artifact cache.');
    }
  }

  dirFor(id) {
    this.assertId(id);
    return path.join(this.analysesDir, id);
  }

  /** Create (or refresh) the cache directory for an analysis. */
  async ensureDir(id) {
    const dir = this.dirFor(id);
    const existing = this.entries.get(id);
    if (existing && this.now() >= existing.expiresAt) {
      // Expired entries must never be revived with their old files.
      await fsp.rm(existing.dir, { recursive: true, force: true, maxRetries: 3 });
      this.entries.delete(id);
    }
    this.entries.set(id, { dir, expiresAt: this.now() + this.ttlMs });
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
    return dir;
  }

  /** Extend the TTL of an existing entry when the user makes progress. */
  async touch(id) {
    this.assertId(id);
    const entry = this.entries.get(id);
    if (!entry) return false;
    if (this.now() >= entry.expiresAt) {
      await this.remove(id);
      return false;
    }
    entry.expiresAt = this.now() + this.ttlMs;
    await fsp.mkdir(entry.dir, { recursive: true, mode: 0o700 });
    return true;
  }

  getPath(id, kind) {
    this.assertId(id);
    const filename = ARTIFACT_FILES[kind];
    if (!filename) return null;
    const entry = this.entries.get(id);
    if (!entry) return null;
    if (this.now() >= entry.expiresAt) {
      void this.remove(id);
      return null;
    }
    const filePath = path.join(entry.dir, filename);
    return fs.existsSync(filePath) ? filePath : null;
  }

  exists(id, kind) {
    return this.getPath(id, kind) !== null;
  }

  status(id) {
    const entry = this.entries.get(id);
    const live = Boolean(entry) && this.now() < entry.expiresAt;
    const artifacts = {
      image: live && this.exists(id, 'image'),
      gradcam: live && this.exists(id, 'gradcam'),
      shap: live && this.exists(id, 'shap'),
      report: live && this.exists(id, 'report'),
    };
    return {
      artifacts,
      expiresAt: live ? new Date(entry.expiresAt).toISOString() : null,
      remainingSeconds: live ? Math.max(0, Math.ceil((entry.expiresAt - this.now()) / 1000)) : 0,
    };
  }

  /** Availability and TTL for any cached file kind (used for leaf photos). */
  fileStatus(id, kind) {
    this.assertId(id);
    const entry = this.entries.get(id);
    const live = Boolean(entry) && this.now() < entry.expiresAt;
    return {
      available: live && this.exists(id, kind),
      expiresAt: live ? new Date(entry.expiresAt).toISOString() : null,
      remainingSeconds: live ? Math.max(0, Math.ceil((entry.expiresAt - this.now()) / 1000)) : 0,
    };
  }

  async remove(id) {
    this.assertId(id);
    const entry = this.entries.get(id);
    this.entries.delete(id);
    const dir = entry?.dir || path.join(this.analysesDir, id);
    await fsp.rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }

  /** Delete a file written by a helper (e.g. a stale report before regenerating). */
  async removeFile(id, kind) {
    const filename = ARTIFACT_FILES[kind];
    if (!filename) return;
    await fsp.rm(path.join(this.dirFor(id), filename), { force: true });
  }

  async cleanupExpired() {
    const now = this.now();
    let removed = 0;
    for (const [id, entry] of this.entries.entries()) {
      if (now >= entry.expiresAt) {
        await this.remove(id);
        removed += 1;
      }
    }
    // Remove orphan directories left by failed requests or older runs.
    let names;
    try {
      names = await fsp.readdir(this.analysesDir);
    } catch {
      return removed;
    }
    for (const name of names) {
      if (!this.entries.has(name)) {
        try {
          await fsp.rm(path.join(this.analysesDir, name), { recursive: true, force: true });
          removed += 1;
        } catch (error) {
          this.logger?.warn({ err: error.message }, 'could not remove orphan artifact directory');
        }
      }
    }
    if (removed > 0) this.logger?.info({ removed }, 'artifact cache cleanup');
    return removed;
  }
}
