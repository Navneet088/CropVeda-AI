import pino from 'pino';

export function createLogger(config) {
  return pino({
    level: config.logLevel,
    base: { service: 'cropveda' },
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'req.headers["x-csrf-token"]',
        'req.headers["x-internal-token"]',
        'res.headers["set-cookie"]',
        'password',
        '*.password',
        'token',
        '*.token',
        'apiKey',
        '*.apiKey',
      ],
      censor: '[redacted]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
}

function pathnameOnly(url) {
  if (typeof url !== 'string') return '';
  const queryIndex = url.indexOf('?');
  return queryIndex === -1 ? url : url.slice(0, queryIndex);
}

export function httpLoggerOptions() {
  return {
    quietReqLogger: true,
    autoLogging: {
      ignore: (req) => pathnameOnly(req.url) === '/api/health',
    },
    serializers: {
      req(req) {
        // Query strings can carry search text, tokens or user input; keep logs
        // to the path and never persist query parameters.
        return { id: req.id, method: req.method, url: pathnameOnly(req.url) };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  };
}
