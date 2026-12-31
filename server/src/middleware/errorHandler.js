import multer from 'multer';
import { AppError, errorPayload, notFound, payloadTooLarge, serviceUnavailable } from '../errors.js';

export function apiNotFound(req, _res, next) {
  next(notFound('NOT_FOUND', 'API route not found.'));
}

export function errorHandler(logger) {
  // Express identifies error handlers by their four arguments.
  return function handleError(error, req, res, _next) {
    if (res.headersSent) return;

    let normalized = error;
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        normalized = payloadTooLarge('The image is larger than the allowed upload size.');
      } else if (error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_FILE_COUNT') {
        normalized = new AppError(400, 'UNEXPECTED_UPLOAD', 'Upload exactly one image in the "image" field.');
      } else {
        normalized = new AppError(400, 'UPLOAD_ERROR', 'The upload could not be processed.');
      }
    } else if (error?.type === 'entity.too.large') {
      normalized = payloadTooLarge('The request body is too large.');
    } else if (error?.type === 'entity.parse.failed') {
      normalized = new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
    } else if (!(error instanceof AppError)) {
      logger?.error({ err: error?.message, stack: error?.stack, method: req.method, url: req.originalUrl }, 'unhandled error');
      normalized = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.');
    }

    if (normalized.status === 503) {
      logger?.warn({ code: normalized.code, url: req.originalUrl }, normalized.message);
    }

    res.status(normalized.status).json(errorPayload(normalized, req.id));
  };
}

export function serviceUnavailableIf(condition, code, message) {
  return condition ? serviceUnavailable(code, message) : null;
}
