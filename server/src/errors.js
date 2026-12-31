export class AppError extends Error {
  constructor(status, code, message, { fields, cause, headers, expose } = {}) {
    super(message, { cause });
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.headers = headers;
    // 4xx messages are user-facing. 5xx messages stay hidden unless a service
    // explicitly marks a curated, safe message with `expose: true`.
    this.expose = expose ?? status < 500;
  }
}

export const badRequest = (code, message, fields) => new AppError(400, code, message, { fields });
export const unauthorized = (message = 'Please sign in to continue.') => new AppError(401, 'UNAUTHENTICATED', message);
export const forbidden = (code = 'FORBIDDEN', message = 'You do not have access to this resource.') => new AppError(403, code, message);
export const notFound = (code = 'NOT_FOUND', message = 'The requested resource was not found.') => new AppError(404, code, message);
export const conflict = (code, message, fields) => new AppError(409, code, message, { fields });
export const gone = (code, message) => new AppError(410, code, message);
export const payloadTooLarge = (message = 'The uploaded file is too large.') => new AppError(413, 'PAYLOAD_TOO_LARGE', message);
export const unsupportedMedia = (code, message) => new AppError(415, code, message);
export const unprocessable = (code, message, fields) => new AppError(422, code, message, { fields });
export const serviceUnavailable = (code, message) => new AppError(503, code, message);

export function errorPayload(error, requestId) {
  return {
    error: {
      code: error.code || 'INTERNAL_ERROR',
      message: error.expose ? error.message : 'Something went wrong on our side. Please try again.',
      ...(error.fields ? { fields: error.fields } : {}),
      ...(requestId ? { requestId } : {}),
    },
  };
}
