import { AppError } from '../errors.js';

/**
 * Cap how many CPU-heavy ML/PDF jobs run at once. Extra requests fail fast
 * with 503 SERVER_BUSY instead of queueing until the container runs out of
 * memory or the platform kills the invocation.
 */
export function createConcurrencyGate({ max }) {
  let active = 0;
  const limit = Math.max(1, Number(max) || 1);

  return function concurrencyGate(_req, res, next) {
    if (active >= limit) {
      if (typeof res.setHeader === 'function') res.setHeader('Retry-After', '5');
      return next(new AppError(
        503,
        'SERVER_BUSY',
        'The server is busy with other analyses. Please try again in a moment.',
      ));
    }
    active += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      active = Math.max(0, active - 1);
    };
    res.once('finish', release);
    res.once('close', release);
    return next();
  };
}
