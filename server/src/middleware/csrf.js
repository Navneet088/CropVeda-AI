import crypto from 'node:crypto';
import { forbidden } from '../errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function ensureCsrfToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('base64url');
  }
  return req.session.csrfToken;
}

export function tokensMatch(supplied, expected) {
  if (typeof supplied !== 'string' || typeof expected !== 'string') return false;
  const left = Buffer.from(supplied, 'utf8');
  const right = Buffer.from(expected, 'utf8');
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * State-changing API requests must come from an allowed origin (when the
 * browser sends Origin) and carry the session-bound CSRF token in a header.
 */
export function createCsrfProtection({ allowedOrigins }) {
  return function csrfProtection(req, _res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    const origin = req.get('origin');
    const fetchSite = req.get('sec-fetch-site');
    if (fetchSite === 'cross-site') {
      return next(forbidden('ORIGIN_NOT_ALLOWED', 'Cross-site requests are not allowed.'));
    }
    if (origin && !allowedOrigins.has(origin)) {
      return next(forbidden('ORIGIN_NOT_ALLOWED', 'Requests from this origin are not allowed.'));
    }

    const supplied = req.get('x-csrf-token');
    const expected = req.session?.csrfToken;
    if (!tokensMatch(supplied, expected)) {
      return next(forbidden('CSRF_TOKEN_INVALID', 'Your session security token is missing or expired. Refresh the page and try again.'));
    }
    return next();
  };
}
