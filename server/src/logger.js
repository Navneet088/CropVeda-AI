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

export function httpLoggerOptions() {
  return {
    quietReqLogger: true,
    autoLogging: {
      ignore: (req) => req.url === '/api/health',
    },
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  };
}
