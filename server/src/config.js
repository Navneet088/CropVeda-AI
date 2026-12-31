import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(currentDir, '../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

export const SUPPORTED_LANGUAGES = [
  'en-IN', 'hi-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN',
  'ml-IN', 'mr-IN', 'gu-IN', 'pa-IN', 'od-IN',
];

const DEFAULT_RATE_LIMITS = {
  auth: { windowMs: 15 * 60 * 1000, limit: 20 },
  register: { windowMs: 60 * 60 * 1000, limit: 10 },
  analysis: { windowMs: 15 * 60 * 1000, limit: 30 },
  ai: { windowMs: 15 * 60 * 1000, limit: 20 },
  report: { windowMs: 15 * 60 * 1000, limit: 15 },
  voice: { windowMs: 15 * 60 * 1000, limit: 15 },
  weather: { windowMs: 15 * 60 * 1000, limit: 90 },
  mandi: { windowMs: 15 * 60 * 1000, limit: 60 },
};

function intFromEnv(env, name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function boolFromEnv(env, name, fallback) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new Error(`${name} must be "true" or "false".`);
}

function parseTrustProxy(raw) {
  if (!raw || raw === 'false') return false;
  if (raw === 'true') return 1;
  const hops = Number(raw);
  return Number.isInteger(hops) && hops >= 0 ? hops : raw;
}

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const host = env.HOST || '127.0.0.1';
  const port = intFromEnv(env, 'PORT', 4000, { min: 1, max: 65535 });
  const appOrigin = (env.APP_ORIGIN || `http://127.0.0.1:${port}`).replace(/\/+$/, '');

  const allowedOrigins = new Set([appOrigin]);
  if (!isProd) {
    allowedOrigins.add(`http://127.0.0.1:${port}`);
    allowedOrigins.add(`http://localhost:${port}`);
    allowedOrigins.add('http://127.0.0.1:5173');
    allowedOrigins.add('http://localhost:5173');
  }

  const databaseUrl = (env.DATABASE_URL || '').trim();
  const sessionSecret = (env.SESSION_SECRET || '').trim();
  const mlInternalToken = (env.ML_INTERNAL_TOKEN || '').trim();

  if (!databaseUrl) throw new Error('DATABASE_URL is required.');
  if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  if (mlInternalToken.length < 16) throw new Error('ML_INTERNAL_TOKEN must be at least 16 characters.');

  const mlPort = intFromEnv(env, 'ML_SERVICE_PORT', 5055, { min: 1, max: 65535 });
  const ttlMinutes = intFromEnv(env, 'ARTIFACT_TTL_MINUTES', 30, { min: 1, max: 1440 });
  const maxUploadBytes = intFromEnv(env, 'UPLOAD_MAX_BYTES', 5 * 1024 * 1024, { min: 1024, max: 25 * 1024 * 1024 });
  // GOOGLE_WETHER_API is a tolerated alias for the misspelled key some local .env files already use.
  const canonicalWeatherKey = (env.GOOGLE_WEATHER_API_KEY || '').trim();
  const aliasWeatherKey = (env.GOOGLE_WETHER_API || '').trim();
  const weatherApiKey = canonicalWeatherKey || aliasWeatherKey;
  // GEMINI_API_KEY is canonical; Gemini_API_Key is a tolerated alias for the mixed-case key already used in some local .env files.
  const geminiApiKey = (env.GEMINI_API_KEY || env.Gemini_API_Key || '').trim();

  return {
    rootDir: ROOT_DIR,
    nodeEnv,
    isProd,
    host,
    port,
    appOrigin,
    allowedOrigins,
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    logLevel: env.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
    databaseUrl,
    databaseCaCert: env.DATABASE_CA_CERT || '',
    sessionSecret,
    sessionMaxAgeMs: 30 * 24 * 60 * 60 * 1000,
    cookieSecure: boolFromEnv(env, 'COOKIE_SECURE', isProd),
    webDist: path.join(ROOT_DIR, 'web', 'dist'),
    schemaPath: path.join(ROOT_DIR, 'schema.sql'),
    upload: { maxBytes: maxUploadBytes },
    cache: {
      dir: env.SOIL_CACHE_DIR ? path.resolve(ROOT_DIR, env.SOIL_CACHE_DIR) : path.join(ROOT_DIR, 'runtime', 'cache'),
      ttlMs: ttlMinutes * 60 * 1000,
      cleanupIntervalMs: intFromEnv(env, 'ARTIFACT_CLEANUP_INTERVAL_SECONDS', 300, { min: 5, max: 3600 }) * 1000,
    },
    ml: {
      url: (env.ML_SERVICE_URL || `http://127.0.0.1:${mlPort}`).replace(/\/+$/, ''),
      host: env.ML_SERVICE_HOST || '127.0.0.1',
      port: mlPort,
      internalToken: mlInternalToken,
      autostart: boolFromEnv(env, 'ML_SERVICE_AUTOSTART', true),
      pythonBin: env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3'),
      startupTimeoutMs: intFromEnv(env, 'ML_STARTUP_TIMEOUT_MS', 180000, { min: 5000, max: 600000 }),
      requestTimeoutMs: intFromEnv(env, 'ML_REQUEST_TIMEOUT_MS', 180000, { min: 5000, max: 600000 }),
    },
    ai: {
      openaiKey: (env.LLM_API_KEY || '').trim(),
      openaiBaseUrl: (env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      openaiModel: (env.LLM_MODEL || 'gpt-4.1-mini').trim(),
      groqKey: (env.GROQ_API_KEY || '').trim(),
      groqBaseUrl: (env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
      groqModel: (env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
      geminiKey: geminiApiKey,
      geminiBaseUrl: (env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, ''),
      geminiModel: (env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
      sarvamKey: (env.SARVAM_API_KEY || '').trim(),
      sarvamModel: (env.SARVAM_CHAT_MODEL || 'sarvam-105b').trim(),
      timeoutMs: intFromEnv(env, 'LLM_TIMEOUT_MS', 25000, { min: 1000, max: 60000 }),
    },
    weather: {
      apiKey: weatherApiKey,
      legacyKeyAlias: !canonicalWeatherKey && Boolean(aliasWeatherKey),
      timeoutMs: intFromEnv(env, 'WEATHER_TIMEOUT_MS', 12000, { min: 2000, max: 60000 }),
      geocodeUrl: 'https://geocoding-api.open-meteo.com/v1/search',
    },
    mandi: {
      apiKey: (env.CEDA_API_KEY || '').trim(),
      baseUrl: (env.CEDA_BASE_URL || 'https://api.ceda.ashoka.edu.in/v1/agmarknet').replace(/\/+$/, ''),
      timeoutMs: intFromEnv(env, 'CEDA_TIMEOUT_MS', 90000, { min: 2000, max: 150000 }),
      cacheTtlMinutes: intFromEnv(env, 'MANDI_CACHE_TTL_MINUTES', 360, { min: 5, max: 10080 }),
      // Cache key namespace; tests point this at a scratch namespace so they
      // never overwrite the live price cache.
      cacheNamespace: (env.MANDI_CACHE_NAMESPACE || 'v1').trim() || 'v1',
    },
    googleClientId: (env.GOOGLE_CLIENT_ID || '').trim(),
    rateLimits: DEFAULT_RATE_LIMITS,
  };
}

// Provider chain in priority order. Every configured provider is tried in turn:
// the next one takes over when the previous one times out, errors or returns invalid JSON.
export function getAiProviders(aiConfig) {
  const providers = [];
  if (aiConfig.openaiKey) {
    providers.push({
      id: 'openai',
      model: aiConfig.openaiModel || 'gpt-4.1-mini',
      baseUrl: aiConfig.openaiBaseUrl || 'https://api.openai.com/v1',
      key: aiConfig.openaiKey,
    });
  }
  if (aiConfig.groqKey) {
    providers.push({
      id: 'groq',
      model: aiConfig.groqModel || 'openai/gpt-oss-120b',
      baseUrl: aiConfig.groqBaseUrl || 'https://api.groq.com/openai/v1',
      key: aiConfig.groqKey,
    });
  }
  if (aiConfig.geminiKey) {
    providers.push({
      id: 'gemini',
      model: aiConfig.geminiModel || 'gemini-2.5-flash',
      baseUrl: aiConfig.geminiBaseUrl || 'https://generativelanguage.googleapis.com/v1beta/openai',
      key: aiConfig.geminiKey,
    });
  }
  if (aiConfig.sarvamKey) {
    providers.push({
      id: 'sarvam',
      model: aiConfig.sarvamModel || 'sarvam-105b',
      baseUrl: 'https://api.sarvam.ai/v1',
      key: aiConfig.sarvamKey,
    });
  }
  return providers;
}

export function getAiProviderLabel(aiConfig) {
  return getAiProviders(aiConfig)[0]?.model || 'rules';
}
