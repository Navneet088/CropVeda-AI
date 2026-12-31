import { unauthorized } from '../errors.js';

export function requireAuth(req, _res, next) {
  if (!req.session?.userId) {
    return next(unauthorized());
  }
  return next();
}
