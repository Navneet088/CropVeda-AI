import { badRequest, notFound } from '../errors.js';
import { formatZodError } from '../validation.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateBody(schema) {
  return function validate(req, _res, next) {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      return next(badRequest('VALIDATION_ERROR', 'Please check the highlighted fields.', formatZodError(result.error)));
    }
    req.validated = result.data;
    return next();
  };
}

export function requireUuidParam(
  name = 'id',
  { code = 'ANALYSIS_NOT_FOUND', message = 'That soil test could not be found.' } = {},
) {
  return function checkParam(req, _res, next) {
    const value = req.params[name];
    if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
      return next(notFound(code, message));
    }
    return next();
  };
}

export function parseUuidOrNotFound(value) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw notFound('ANALYSIS_NOT_FOUND', 'That soil test could not be found.');
  }
  return value;
}
