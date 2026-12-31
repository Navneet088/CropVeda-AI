import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { AppError, notFound } from './errors.js';
import { httpLoggerOptions } from './logger.js';
import { createCsrfProtection, ensureCsrfToken } from './middleware/csrf.js';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter, SESSION_COOKIE_NAME } from './routes/auth.js';
import { createAnalysesRouter } from './routes/analyses.js';
import { createPlantDiseaseRouter } from './routes/plantDisease.js';
import { createWeatherRouter } from './routes/weather.js';
import { createMandiRouter } from './routes/mandi.js';
import { createWeatherService } from './services/weather.js';
import { createMandiService } from './services/mandi.js';
import { SUPPORTED_LANGUAGES } from './config.js';
import {
  CATEGORICAL_OPTIONS,
  CROP_LABELS,
  FERTILIZER_CLASSES,
  FERTILIZER_FEATURE_KEYS,
  SOIL_CLASSES,
} from './services/options.js';

function createLimiters(config, logger) {
  const make = (name, { keyByUser = false } = {}) => {
    const { windowMs, limit } = config.rateLimits[name];
    const options = {
      windowMs,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Please wait a little and try again.')),
    };
    if (keyByUser) {
      options.keyGenerator = (req) => (
        req.session?.userId ? `user:${req.session.userId}` : `ip:${ipKeyGenerator(req.ip, 56)}`
      );
    }
    const limiter = rateLimit(options);
    return (req, res, next) => limiter(req, res, (error) => {
      if (error) {
        logger?.warn({ err: error?.message }, 'rate limiter error');
        return next(error);
      }
      return next();
    });
  };
  return {
    auth: make('auth'),
    register: make('register'),
    analysis: make('analysis', { keyByUser: true }),
    ai: make('ai', { keyByUser: true }),
    report: make('report', { keyByUser: true }),
    voice: make('voice', { keyByUser: true }),
    weather: make('weather', { keyByUser: true }),
    mandi: make('mandi', { keyByUser: true }),
  };
}

export function createApp({ config, db, cache, ml, ai, logger, verifyGoogle = null, weather = null, mandi = null }) {
  const app = express();
  const weatherService = weather || createWeatherService({ config, logger });
  const mandiService = mandi || createMandiService({ config, db, logger });
  app.disable('x-powered-by');
  if (config.trustProxy !== false) app.set('trust proxy', config.trustProxy);

  app.use(pinoHttp({ logger, ...httpLoggerOptions() }));

  // Google Identity Services is only allowed in the CSP when it is configured.
  const googleSignIn = Boolean(config.googleClientId);
  const cspDirectives = {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    scriptSrc: ["'self'", ...(googleSignIn ? ['https://accounts.google.com/gsi/client'] : [])],
    styleSrc: ["'self'", "'unsafe-inline'", ...(googleSignIn ? ['https://accounts.google.com/gsi/style'] : [])],
    imgSrc: [
      "'self'", 'data:', 'blob:',
      ...(googleSignIn ? ['https://*.googleusercontent.com', 'https://lh3.googleusercontent.com'] : []),
    ],
    fontSrc: ["'self'", 'data:'],
    mediaSrc: ["'self'", 'data:', 'blob:'],
    connectSrc: ["'self'", ...(googleSignIn ? ['https://accounts.google.com/gsi/'] : [])],
    frameSrc: ["'self'", ...(googleSignIn ? ['https://accounts.google.com/gsi/'] : [])],
    workerSrc: ["'self'", 'blob:'],
    upgradeInsecureRequests: config.isProd ? [] : null,
  };
  app.use(helmet({
    contentSecurityPolicy: { directives: cspDirectives },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
  }));
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  const PgSession = connectPgSimple(session);
  const sessionStore = new PgSession({
    pool: db,
    tableName: 'user_sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 900,
  });
  app.use(session({
    name: SESSION_COOKIE_NAME,
    secret: config.sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
      maxAge: config.sessionMaxAgeMs,
      path: '/',
    },
  }));

  const limiters = createLimiters(config, logger);
  app.use('/api/auth/login', limiters.auth);
  app.use('/api/auth/google', limiters.auth);
  app.use('/api/auth/register', limiters.register);
  app.use('/api', createCsrfProtection({ allowedOrigins: config.allowedOrigins }));

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  app.get('/api/health', async (_req, res) => {
    let database = false;
    let mlReady;
    try {
      await db.query('SELECT 1');
      database = true;
    } catch (error) {
      logger?.warn({ err: error?.message }, 'health check: database unavailable');
    }
    try {
      mlReady = await ml.health();
    } catch {
      mlReady = false;
    }
    const ok = database && mlReady;
    res.status(ok ? 200 : 503).json({
      ok,
      database,
      mlService: mlReady,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/meta', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json({
      soilClasses: SOIL_CLASSES,
      cropLabels: CROP_LABELS,
      categoricalOptions: CATEGORICAL_OPTIONS,
      fertilizerClasses: FERTILIZER_CLASSES,
      fertilizerFeatureKeys: FERTILIZER_FEATURE_KEYS,
      voiceLanguages: SUPPORTED_LANGUAGES,
      aiProvider: ai.provider,
      googleSignInEnabled: Boolean(config.googleClientId),
      weatherEnabled: Boolean(weatherService.configured),
      mandiEnabled: Boolean(mandiService.configured),
    });
  });

  app.get('/api/auth/session', (req, res, next) => {
    // The router handler owns the response; ensure a token exists even on errors later.
    ensureCsrfToken(req);
    next();
  });

  app.use('/api', createAuthRouter({
    config,
    db,
    logger,
    verifyGoogle,
    weatherEnabled: Boolean(weatherService.configured),
    mandiEnabled: Boolean(mandiService.configured),
  }));
  app.use('/api', createAnalysesRouter({ config, db, cache, ml, ai, logger, limiters }));
  app.use('/api', createPlantDiseaseRouter({ config, db, cache, ml, ai, logger, limiters }));
  app.use('/api', createWeatherRouter({ db, weather: weatherService, ai, logger, limiters }));
  app.use('/api', createMandiRouter({ mandi: mandiService, limiters }));

  app.use('/api', apiNotFound);

  // -------------------------------------------------------------------------
  // Built frontend
  // -------------------------------------------------------------------------

  const indexFile = path.join(config.webDist, 'index.html');
  if (fs.existsSync(indexFile)) {
    app.use(express.static(config.webDist, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || !req.accepts('html')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(indexFile);
    });
  } else {
    app.get('/', (_req, res) => {
      res.status(503).type('text/plain').send('The CropVeda AI frontend has not been built yet. Run "npm run build" and restart the server.');
    });
  }

  app.use((_req, _res, next) => next(notFound('NOT_FOUND', 'Page not found.')));
  app.use(errorHandler(logger));

  return app;
}
