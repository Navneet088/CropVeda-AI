import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

async function isHealthy(url) {
  try {
    const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const data = await response.json();
    return data?.ok === true;
  } catch {
    return false;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Make sure the local Python ML sidecar is answering. If nothing is listening
 * and autostart is enabled, spawn it from the project root and wait for health.
 */
export async function ensureMlService({ config, logger }) {
  if (await isHealthy(config.ml.url)) {
    logger?.info({ url: config.ml.url }, 'using already running ML sidecar');
    return { child: null, stop() {} };
  }

  if (!config.ml.autostart) {
    throw new Error(`ML sidecar is not reachable at ${config.ml.url} and ML_SERVICE_AUTOSTART is disabled.`);
  }

  const logDir = path.join(config.rootDir, 'runtime', 'logs');
  fs.mkdirSync(logDir, { recursive: true });
  const logPath = path.join(logDir, 'ml-service.log');
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });
  const pythonBin = config.ml.pythonBin;

  logger?.info({ pythonBin, port: config.ml.port, logPath }, 'starting ML sidecar');
  const child = spawn(pythonBin, ['-u', '-m', 'ml_service.server'], {
    cwd: config.rootDir,
    env: {
      ...process.env,
      ML_INTERNAL_TOKEN: config.ml.internalToken,
      ML_SERVICE_HOST: config.ml.host,
      ML_SERVICE_PORT: String(config.ml.port),
      SOIL_CACHE_DIR: config.cache.dir,
      PYTHONUNBUFFERED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout.pipe(logStream);
  child.stderr.pipe(logStream);

  let exitInfo = null;
  child.on('error', (error) => {
    exitInfo = { error };
  });
  child.on('exit', (code, signal) => {
    exitInfo = { code, signal };
    if (!stopped) logger?.error({ code, signal, logPath }, 'ML sidecar exited');
  });

  let stopped = false;
  const stop = () => {
    stopped = true;
    if (!child.killed) {
      try {
        child.kill();
      } catch {
        // Process already gone.
      }
    }
    logStream.end();
  };

  const deadline = Date.now() + config.ml.startupTimeoutMs;
  while (Date.now() < deadline) {
    if (exitInfo) {
      stop();
      const reason = exitInfo.error
        ? exitInfo.error.message
        : `exit code ${exitInfo.code}${exitInfo.signal ? `, signal ${exitInfo.signal}` : ''}`;
      throw new Error(`ML sidecar failed to start (${reason}). See ${logPath}.`);
    }
    if (await isHealthy(config.ml.url)) {
      logger?.info({ url: config.ml.url, pid: child.pid, logPath }, 'ML sidecar is ready');
      return { child, stop, logPath };
    }
    await wait(500);
  }

  stop();
  throw new Error(`ML sidecar did not become ready within ${Math.round(config.ml.startupTimeoutMs / 1000)}s. See ${logPath}.`);
}
