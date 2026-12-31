import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, getAiProviderLabel } from '../src/config.js';
import { sslConfigFor } from '../src/db.js';

const BASE_ENV = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  SESSION_SECRET: 's'.repeat(40),
  ML_INTERNAL_TOKEN: 't'.repeat(24),
};

describe('loadConfig', () => {
  test('applies defaults for a local development setup', () => {
    const config = loadConfig(BASE_ENV);
    assert.equal(config.port, 4000);
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.appOrigin, 'http://127.0.0.1:4000');
    assert.equal(config.cookieSecure, false);
    assert.equal(config.cache.ttlMs, 30 * 60 * 1000);
    assert.equal(config.upload.maxBytes, 5 * 1024 * 1024);
    assert.equal(config.ml.port, 5055);
    assert.equal(config.ai.openaiModel, 'gpt-4.1-mini');
    assert.equal(config.ai.groqModel, 'openai/gpt-oss-120b');
    assert.equal(config.ai.groqBaseUrl, 'https://api.groq.com/openai/v1');
    assert.equal(config.ai.geminiModel, 'gemini-2.5-flash');
    assert.equal(config.ai.geminiBaseUrl, 'https://generativelanguage.googleapis.com/v1beta/openai');
    assert.equal(config.ai.sarvamModel, 'sarvam-105b');
    assert.equal(config.ai.groqKey, '');
    assert.equal(config.ai.geminiKey, '');
    assert.equal(config.logLevel, 'info');
    assert.ok(config.allowedOrigins.has('http://127.0.0.1:5173'));
  });

  test('production defaults to secure cookies and same-origin policy only', () => {
    const config = loadConfig({ ...BASE_ENV, NODE_ENV: 'production', APP_ORIGIN: 'https://soil.example.org/' });
    assert.equal(config.isProd, true);
    assert.equal(config.cookieSecure, true);
    assert.equal(config.appOrigin, 'https://soil.example.org');
    assert.deepEqual([...config.allowedOrigins], ['https://soil.example.org']);
    assert.equal(config.logLevel, 'info');
  });

  test('production remote databases require verified TLS and a CA certificate', () => {
    const production = {
      ...BASE_ENV,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://soil.example.org',
      DATABASE_URL: 'postgresql://user:pass@db.example.org:5432/postgres',
    };
    assert.throws(() => loadConfig(production), /DATABASE_CA_CERT is required/);
    for (const mode of ['disable', 'allow', 'prefer']) {
      assert.throws(
        () => loadConfig({ ...production, DATABASE_URL: `${production.DATABASE_URL}?sslmode=${mode}`, DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----\\ncert' }),
        /must require TLS/,
      );
    }
    const withCa = loadConfig({
      ...production,
      DATABASE_CA_CERT: '-----BEGIN CERTIFICATE-----\\ncert\\n-----END CERTIFICATE-----',
    });
    assert.match(withCa.databaseCaCert, /^-----BEGIN CERTIFICATE-----\ncert\n-----END CERTIFICATE-----\n$/);
    // Local production databases (for example a container with a local Postgres) do not need a remote CA.
    assert.doesNotThrow(() => loadConfig({ ...production, DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/postgres' }));
  });

  test('sslConfigFor fails closed for verified remote connections', () => {
    const ca = '-----BEGIN CERTIFICATE-----\ncert\n-----END CERTIFICATE-----\n';
    assert.throws(
      () => sslConfigFor('postgresql://u:p@db.example.org:5432/postgres', '', { requireVerified: true }),
      /DATABASE_CA_CERT is required/,
    );
    assert.throws(
      () => sslConfigFor('postgresql://u:p@db.example.org:5432/postgres?sslmode=disable', ca, { requireVerified: true }),
      /must require TLS/,
    );
    assert.deepEqual(
      sslConfigFor('postgresql://u:p@db.example.org:5432/postgres', ca, { requireVerified: true }),
      { rejectUnauthorized: true, ca },
    );
    assert.deepEqual(
      sslConfigFor('postgresql://u:p@db.example.org:5432/postgres?sslmode=require', ca, { requireVerified: true }),
      { rejectUnauthorized: true, ca },
    );
    assert.deepEqual(
      sslConfigFor('postgresql://u:p@db.example.org:5432/postgres', '', { requireVerified: false }),
      { rejectUnauthorized: false },
    );
    assert.equal(sslConfigFor('postgresql://u:p@127.0.0.1:5432/postgres', ''), undefined);
  });

  test('test environment silences logs', () => {
    const config = loadConfig({ ...BASE_ENV, NODE_ENV: 'test' });
    assert.equal(config.nodeEnv, 'test');
    assert.equal(config.logLevel, 'silent');
  });

  test('requires database URL, a long session secret and an internal ML token', () => {
    assert.throws(() => loadConfig({ ...BASE_ENV, DATABASE_URL: '' }), /DATABASE_URL is required/);
    assert.throws(() => loadConfig({ ...BASE_ENV, SESSION_SECRET: 'short' }), /SESSION_SECRET must be at least 32/);
    assert.throws(() => loadConfig({ ...BASE_ENV, ML_INTERNAL_TOKEN: 'short' }), /ML_INTERNAL_TOKEN must be at least 16/);
  });

  test('rejects invalid numeric and boolean variables', () => {
    assert.throws(() => loadConfig({ ...BASE_ENV, PORT: '70000' }), /PORT must be an integer/);
    assert.throws(() => loadConfig({ ...BASE_ENV, PORT: 'abc' }), /PORT must be an integer/);
    assert.throws(() => loadConfig({ ...BASE_ENV, ARTIFACT_TTL_MINUTES: '0' }), /ARTIFACT_TTL_MINUTES must be an integer/);
    assert.throws(() => loadConfig({ ...BASE_ENV, COOKIE_SECURE: 'yes' }), /COOKIE_SECURE must be "true" or "false"/);
  });

  test('configures the Google Weather key with the legacy alias', () => {
    const canonical = loadConfig({ ...BASE_ENV, GOOGLE_WEATHER_API_KEY: ' canonical-key ' });
    assert.equal(canonical.weather.apiKey, 'canonical-key');
    assert.equal(canonical.weather.legacyKeyAlias, false);
    assert.equal(loadConfig(BASE_ENV).weather.apiKey, '');
    assert.equal(loadConfig(BASE_ENV).weather.timeoutMs, 12000);

    const alias = loadConfig({ ...BASE_ENV, GOOGLE_WETHER_API: 'legacy-key' });
    assert.equal(alias.weather.apiKey, 'legacy-key');
    assert.equal(alias.weather.legacyKeyAlias, true);

    const both = loadConfig({ ...BASE_ENV, GOOGLE_WEATHER_API_KEY: 'canonical-key', GOOGLE_WETHER_API: 'legacy-key' });
    assert.equal(both.weather.apiKey, 'canonical-key');
    assert.equal(both.weather.legacyKeyAlias, false);

    assert.throws(() => loadConfig({ ...BASE_ENV, WEATHER_TIMEOUT_MS: '10' }), /WEATHER_TIMEOUT_MS must be an integer/);
    assert.throws(() => loadConfig({ ...BASE_ENV, WEATHER_TIMEOUT_MS: 'abc' }), /WEATHER_TIMEOUT_MS must be an integer/);
  });

  test('parses trust proxy and AI provider label', () => {
    assert.equal(loadConfig({ ...BASE_ENV, TRUST_PROXY: 'true' }).trustProxy, 1);
    assert.equal(loadConfig({ ...BASE_ENV, TRUST_PROXY: '2' }).trustProxy, 2);
    assert.equal(loadConfig({ ...BASE_ENV, TRUST_PROXY: 'false' }).trustProxy, false);

    assert.equal(getAiProviderLabel({ openaiKey: 'k', openaiModel: 'gpt-x', sarvamKey: 's' }), 'gpt-x');
    assert.equal(getAiProviderLabel({ openaiKey: '', sarvamModel: 'sarvam-105b', sarvamKey: 's' }), 'sarvam-105b');
    assert.equal(getAiProviderLabel({ openaiKey: '', sarvamKey: '' }), 'rules');
  });

  test('configures Groq and Gemini keys with priority and the mixed-case Gemini alias', () => {
    const withKeys = loadConfig({
      ...BASE_ENV,
      GROQ_API_KEY: ' groq-key ',
      Gemini_API_Key: ' gemini-key ',
      GROQ_MODEL: 'openai/gpt-oss-20b',
      GEMINI_MODEL: 'gemini-2.5-flash-lite',
    });
    assert.equal(withKeys.ai.groqKey, 'groq-key');
    assert.equal(withKeys.ai.geminiKey, 'gemini-key');
    assert.equal(withKeys.ai.groqModel, 'openai/gpt-oss-20b');
    assert.equal(withKeys.ai.geminiModel, 'gemini-2.5-flash-lite');
    assert.equal(getAiProviderLabel(withKeys.ai), 'openai/gpt-oss-20b');

    const canonical = loadConfig({
      ...BASE_ENV,
      GROQ_API_KEY: '',
      Gemini_API_Key: 'alias-key',
      GEMINI_API_KEY: 'canonical-key',
    });
    assert.equal(canonical.ai.geminiKey, 'canonical-key');
    assert.equal(getAiProviderLabel(canonical.ai), 'gemini-2.5-flash');

    const all = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: 'openai-key',
      GROQ_API_KEY: 'groq-key',
      GEMINI_API_KEY: 'gemini-key',
      SARVAM_API_KEY: 'sarvam-key',
    });
    assert.equal(getAiProviderLabel(all.ai), 'gpt-4.1-mini');
  });
});
