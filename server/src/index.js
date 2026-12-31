import http from 'node:http';
import { getAiProviderLabel, loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createPool } from './db.js';
import { createApp } from './app.js';
import { ArtifactCache } from './services/artifactCache.js';
import { createMlClient } from './services/mlClient.js';
import { createAiService } from './services/ai.js';
import { createWeatherService } from './services/weather.js';
import { createMandiService } from './services/mandi.js';
import { ensureMlService } from './services/sidecar.js';

async function main() {
  const config = loadConfig();
  const logger = createLogger(config);
  const db = createPool(config);
  const cache = new ArtifactCache({
    rootDir: config.cache.dir,
    ttlMs: config.cache.ttlMs,
    cleanupIntervalMs: config.cache.cleanupIntervalMs,
    logger,
  });
  const ml = createMlClient({ config, logger });
  const ai = createAiService({ config, logger });
  const weather = createWeatherService({ config, logger });
  const mandi = createMandiService({ config, db, logger });

  await cache.init();
  logger.info({ dir: config.cache.dir, ttlMinutes: Math.round(config.cache.ttlMs / 60000) }, 'artifact cache ready');

  // Fail fast if the database is unreachable or schema.sql has not been applied.
  try {
    await db.query('SELECT 1 FROM users LIMIT 1');
    await db.query('SELECT 1 FROM analyses LIMIT 1');
    await db.query('SELECT 1 FROM weather_daily_history LIMIT 1');
    await db.query('SELECT 1 FROM plant_disease_scans LIMIT 1');
    await db.query('SELECT 1 FROM mandi_price_cache LIMIT 1');
    await db.query('SELECT 1 FROM usage_counters LIMIT 1');
  } catch (error) {
    logger.error({ err: error.message }, 'database check failed. Run "npm run db:setup" and verify DATABASE_URL.');
    cache.stop();
    await db.end().catch(() => {});
    process.exitCode = 1;
    return;
  }

  let sidecar;
  try {
    sidecar = await ensureMlService({ config, logger });
  } catch (error) {
    logger?.warn({ err: error.message }, 'ML sidecar unavailable; continuing without ML services');
    // Continue without the ML sidecar; /api/health reports { ok: false } (503)
    // while the database and Node API stay up.
    sidecar = { child: null, stop() {} };
  }

  if (config.weather.legacyKeyAlias) {
    logger.warn('GOOGLE_WETHER_API is a legacy alias; rename it to GOOGLE_WEATHER_API_KEY in .env.');
  }

  const app = createApp({ config, db, cache, ml, ai, logger, weather, mandi });
  const server = http.createServer(app);
  server.headersTimeout = 20000;
  server.requestTimeout = 300000;
  server.keepAliveTimeout = 65000;

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, resolve);
  });

  logger.info(
    {
      url: `http://${config.host}:${config.port}`,
      env: config.nodeEnv,
      aiProvider: ai.provider,
      aiModel: getAiProviderLabel(config.ai),
      googleSignIn: Boolean(config.googleClientId),
      weatherConfigured: Boolean(weather.configured),
      mandiConfigured: Boolean(mandi.configured),
    },
    'CropVeda AI server listening',
  );

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    cache.stop();
    await new Promise((resolve) => server.close(resolve));
    sidecar.stop();
    await db.end().catch(() => {});
    process.exit(0);
  }

  process.on('SIGINT', () => { void shutdown('SIGINT'); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
}

main().catch((error) => {
  process.stderr.write(`[cropveda] startup failed: ${error?.message || error}\n`);
  process.exit(1);
});
