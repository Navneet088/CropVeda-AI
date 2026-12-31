import crypto from 'node:crypto';
import { forbidden } from '../errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ANON_TOKEN_VERSION = 'v1';
export const ANON_CSRF_TTL_MS = 2 * 60 * 60 * 1000;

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

function signAnonymousToken(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

/**
 * Signed, stateless CSRF token for signed-out visitors. Issuing it never
 * touches the session store, so anonymous page loads do not write rows to
 * user_sessions. The token is bound to no account and expires quickly.
 */
export function issueAnonymousCsrfToken(secret, { now = Date.now(), ttlMs = ANON_CSRF_TTL_MS } = {}) {
  const expires = now + ttlMs;
  const nonce = crypto.randomBytes(18).toString('base64url');
  const payload = `${ANON_TOKEN_VERSION}.${expires}.${nonce}`;
  return `${payload}.${signAnonymousToken(secret, payload)}`;
}

export function verifyAnonymousCsrfToken(secret, token, { now = Date.now() } = {}) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [version, expiresRaw, nonce, signature] = parts;
  if (version !== ANON_TOKEN_VERSION || !nonce) return false;
  const expires = Number(expiresRaw);
  if (!Number.isInteger(expires) || expires <= now || expires > now + ANON_CSRF_TTL_MS + 60_000) return false;
  const payload = `${version}.${expiresRaw}.${nonce}`;
  return tokensMatch(signature, signAnonymousToken(secret, payload));
}

/**
 * State-changing API requests must come from an allowed origin (when the
 * browser sends Origin) and carry a CSRF token: session-bound once signed in,
 * or a short-lived signed stateless token before sign-in.
 */
export function createCsrfProtection({ allowedOrigins, secret }) {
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
    const sessionToken = req.session?.csrfToken;
    let valid;
    if (req.session?.userId) {
      // Signed-in requests must present the token stored in their own session.
      valid = tokensMatch(supplied, sessionToken);
    } else {
      valid = verifyAnonymousCsrfToken(secret, supplied)
        || (Boolean(sessionToken) && tokensMatch(supplied, sessionToken));
    }
    if (!valid) {
      return next(forbidden('CSRF_TOKEN_INVALID', 'Your session security token is missing or expired. Refresh the page and try again.'));
    }
    return next();
  };
}
