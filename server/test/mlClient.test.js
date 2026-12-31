import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createMlClient } from '../src/services/mlClient.js';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  SESSION_SECRET: 's'.repeat(40),
  ML_INTERNAL_TOKEN: 't'.repeat(24),
  ML_SERVICE_URL: 'http://127.0.0.1:5999',
  LLM_API_KEY: '',
  SARVAM_API_KEY: '',
};

function makeConfig() {
  return loadConfig(BASE_ENV);
}

describe('mlClient plant disease', () => {
  test('posts the cached image path with the internal token and returns the prediction', async () => {
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          label: 'Tomato___Healthy',
          classId: 1,
          confidence: 0.9,
          predictions: [{ label: 'Tomato___Healthy', probability: 0.9 }],
          classCount: 76,
        }),
      };
    };
    const client = createMlClient({ config: makeConfig(), fetchImpl });
    const result = await client.plantDisease({ imagePath: '/tmp/cache/analyses/x/leaf.jpg' });
    assert.equal(result.label, 'Tomato___Healthy');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'http://127.0.0.1:5999/plant-disease');
    assert.equal(requests[0].options.headers['X-Internal-Token'], 't'.repeat(24));
    assert.deepEqual(requests[0].body, { image_path: '/tmp/cache/analyses/x/leaf.jpg' });
  });

  test('maps an unavailable plant model to 503 PLANT_MODEL_UNAVAILABLE', async () => {
    const fetchImpl = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: { code: 'PLANT_MODEL_UNAVAILABLE', message: 'Model missing' } }),
    });
    const client = createMlClient({ config: makeConfig(), fetchImpl });
    await assert.rejects(
      () => client.plantDisease({ imagePath: '/tmp/x/leaf.jpg' }),
      (error) => error.status === 503
        && error.code === 'PLANT_MODEL_UNAVAILABLE'
        && /not available on this server/.test(error.message),
    );
  });

  test('keeps other plant failures generic and unreachable sidecars as ML_UNAVAILABLE', async () => {
    const failing = createMlClient({
      config: makeConfig(),
      fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ error: { code: 'ML_FAILURE' } }) }),
    });
    await assert.rejects(
      () => failing.plantDisease({ imagePath: '/tmp/x/leaf.jpg' }),
      (error) => error.status === 503 && error.code === 'ML_UNAVAILABLE',
    );

    const down = createMlClient({
      config: makeConfig(),
      fetchImpl: async () => { throw new TypeError('fetch failed'); },
    });
    await assert.rejects(
      () => down.plantDisease({ imagePath: '/tmp/x/leaf.jpg' }),
      (error) => error.status === 503 && error.code === 'ML_UNAVAILABLE',
    );
  });
});
