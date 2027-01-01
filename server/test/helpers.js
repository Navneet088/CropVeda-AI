import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/logger.js';
import { createPool } from '../src/db.js';
import { ArtifactCache } from '../src/services/artifactCache.js';
import { createApp } from '../src/app.js';

export const TEST_PASSWORD = 'FieldTest2026';

export async function makeImage(format = 'jpeg') {
  const image = sharp({
    create: { width: 96, height: 96, channels: 3, background: { r: 122, g: 92, b: 64 } },
  });
  return format === 'png' ? image.png().toBuffer() : image.jpeg().toBuffer();
}

export function createFakeMl({ healthy = true, plantResult = null } = {}) {
  const calls = { soil: 0, crop: 0, fertilizer: 0, report: 0, voice: 0, health: 0, plantDisease: 0 };
  const state = {
    lastCropInputs: null,
    lastFertilizerFeatures: null,
    lastReport: null,
    lastVoice: null,
    lastPlantImagePath: null,
  };
  return {
    calls,
    state,
    health: async () => {
      calls.health += 1;
      return healthy;
    },
    soil: async ({ outputDir }) => {
      calls.soil += 1;
      await sharp({
        create: { width: 96, height: 96, channels: 3, background: { r: 200, g: 90, b: 40 } },
      }).jpeg().toFile(path.join(outputDir, 'gradcam.jpg'));
      return {
        soilType: 'Black Soil',
        confidence: 0.82,
        classId: 0,
        probabilities: [
          { soilType: 'Black Soil', probability: 0.82 },
          { soilType: 'Cinder Soil', probability: 0.07 },
          { soilType: 'Laterite Soil', probability: 0.05 },
          { soilType: 'Peat Soil', probability: 0.04 },
          { soilType: 'Yellow Soil', probability: 0.02 },
        ],
      };
    },
    crop: async (inputs) => {
      calls.crop += 1;
      state.lastCropInputs = inputs;
      return {
        recommendedCrop: 'cotton',
        confidence: 0.71,
        topCrops: [
          { crop: 'cotton', probability: 0.71 },
          { crop: 'maize', probability: 0.12 },
          { crop: 'rice', probability: 0.07 },
          { crop: 'mungbean', probability: 0.05 },
          { crop: 'blackgram', probability: 0.03 },
          { crop: 'banana', probability: 0.02 },
        ],
      };
    },
    fertilizer: async ({ features, outputDir }) => {
      calls.fertilizer += 1;
      state.lastFertilizerFeatures = features;
      await sharp({
        create: { width: 320, height: 200, channels: 3, background: { r: 240, g: 230, b: 210 } },
      }).png().toFile(path.join(outputDir, 'shap.png'));
      return {
        fertilizer: 'DAP',
        confidence: 0.66,
        topFertilizers: [
          { fertilizer: 'DAP', probability: 0.66 },
          { fertilizer: 'NPK', probability: 0.14 },
          { fertilizer: 'Urea', probability: 0.08 },
          { fertilizer: 'Compost', probability: 0.05 },
          { fertilizer: 'SSP', probability: 0.04 },
          { fertilizer: 'MOP', probability: 0.02 },
          { fertilizer: 'Zinc Sulphate', probability: 0.01 },
        ],
        topFeatures: [
          { feature: 'soilPh', shap_value: 0.42 },
          { feature: 'nitrogen', shap_value: 0.31 },
          { feature: 'organicCarbon', shap_value: -0.18 },
        ],
      };
    },
    plantDisease: async ({ imagePath }) => {
      calls.plantDisease += 1;
      state.lastPlantImagePath = imagePath;
      if (plantResult) return plantResult;
      return {
        label: 'Tomato___Early_Blight',
        classId: 0,
        confidence: 0.912,
        predictions: [
          { label: 'Tomato___Early_Blight', probability: 0.912 },
          { label: 'Tomato___Late_Blight', probability: 0.043 },
          { label: 'Tomato___Septoria_Leaf_Spot', probability: 0.021 },
          { label: 'Tomato___Target_Spot', probability: 0.012 },
          { label: 'Tomato___Leaf_Mold', probability: 0.006 },
        ],
        classCount: 76,
      };
    },
    report: async ({ data, outputPath }) => {
      calls.report += 1;
      state.lastReport = data;
      await fsp.writeFile(outputPath, Buffer.from('%PDF-1.4\n% CropVeda AI test report\n'));
    },
    voice: async ({ text, language }) => {
      calls.voice += 1;
      state.lastVoice = { text, language };
      return {
        audio: Buffer.from('RIFF-test-wav').toString('base64'),
        language,
        translatedText: `[${language}] ${text}`,
      };
    },
  };
}

export function createFakeAi() {
  const calls = [];
  return {
    provider: 'test-ai',
    calls,
    generate: async (stage, context) => {
      calls.push({ stage, context });
      return {
        title: `${stage} field note`,
        summary: `Test summary for the ${stage} stage.`,
        sections: [
          { heading: 'First point', body: 'First section body text for the test.' },
          { heading: 'Second point', body: 'Second section body text for the test.' },
        ],
        ...(stage === 'plant_disease'
          ? {
            medicines: [{
              name: 'Mancozeb 75% WP',
              type: 'Fungicide',
              purpose: 'Protects leaves against early blight spread.',
              howToUse: 'Spray in the cool part of the day using the dose printed on the product label.',
              safety: 'Wear gloves, a mask and full sleeves while spraying.',
            }],
          }
          : {}),
        actions: ['Confirm the decision with a local agriculture officer.'],
        translations: {
          hi: {
            title: `${stage} फ़ील्ड नोट`,
            summary: `परीक्षण के लिए ${stage} चरण का हिंदी सारांश।`,
            sections: [
              { heading: 'पहला बिंदु', body: 'परीक्षण के लिए पहले हिस्से का हिंदी विवरण।' },
              { heading: 'दूसरा बिंदु', body: 'परीक्षण के लिए दूसरे हिस्से का हिंदी विवरण।' },
            ],
            actions: ['स्थानीय कृषि अधिकारी से निर्णय की पुष्टि करें।'],
            ...(stage === 'plant_disease'
              ? {
                medicines: [{
                  purpose: 'पत्तियों पर झुलसा रोग फैलने से रोकता है।',
                  howToUse: 'दिन के ठंडे समय में लेबल पर लिखी मात्रा का छिड़काव करें और पत्तियों को अच्छी तरह ढकें।',
                  safety: 'छिड़काव के समय दस्ताने, मास्क और पूरी बाजू के कपड़े पहनें।',
                }],
              }
              : {}),
          },
        },
        source: 'rules',
        provider: 'test-rules',
        generatedAt: new Date().toISOString(),
      };
    },
  };
}

export async function createHarness({
  env = {},
  ml = null,
  ai = null,
  weather = null,
  mandi = null,
  verifyGoogle = null,
  mutateConfig = null,
} = {}) {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'cropveda-test-'));
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    GOOGLE_CLIENT_ID: '',
    GOOGLE_WEATHER_API_KEY: '',
    GOOGLE_WETHER_API: '',
    DATA_GOV_API_KEY: '',
    CEDA_API_KEY: '',
    MANDI_CACHE_NAMESPACE: 'test',
    SOIL_CACHE_DIR: path.join(tmpDir, 'cache'),
    ARTIFACT_CLEANUP_INTERVAL_SECONDS: '3600',
    ...env,
  });
  mutateConfig?.(config);
  const logger = createLogger(config);
  const db = createPool(config);
  const cache = new ArtifactCache({
    rootDir: config.cache.dir,
    ttlMs: config.cache.ttlMs,
    cleanupIntervalMs: config.cache.cleanupIntervalMs || 3600000,
    logger,
  });
  await cache.init();
  const fakeMl = ml || createFakeMl();
  const fakeAi = ai || createFakeAi();
  const app = createApp({
    config,
    db,
    cache,
    ml: fakeMl,
    ai: fakeAi,
    logger,
    verifyGoogle,
    weather,
    mandi,
  });

  async function cleanup() {
    cache.stop();
    await db.end().catch(() => {});
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  return { config, db, cache, ml: fakeMl, ai: fakeAi, app, tmpDir, logger, cleanup };
}

export function createClient(app) {
  const agent = request.agent(app);
  const state = { csrf: null };
  const attachCsrf = (test) => test.set('X-CSRF-Token', state.csrf || '');
  return {
    agent,
    get csrf() {
      return state.csrf;
    },
    setCsrf(token) {
      state.csrf = token;
    },
    async bootstrap() {
      const res = await agent.get('/api/auth/session').expect(200);
      state.csrf = res.body.csrfToken;
      return res;
    },
    get(path) {
      return agent.get(path);
    },
    post(path, body) {
      return attachCsrf(agent.post(path)).send(body ?? {});
    },
    patch(path, body) {
      return attachCsrf(agent.patch(path)).send(body ?? {});
    },
    delete(path, body) {
      const test = attachCsrf(agent.delete(path));
      return body === undefined ? test : test.send(body);
    },
    upload(path, buffer, filename = 'soil.jpg', contentType = 'image/jpeg') {
      return attachCsrf(agent.post(path)).attach('image', buffer, { filename, contentType });
    },
    binaryPost(path) {
      return attachCsrf(agent.post(path)).buffer(true).parse((res, callback) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    },
  };
}

export async function cleanupTestUsers(db, prefix) {
  const pattern = `${prefix}%`;
  await db.query(
    "DELETE FROM user_sessions WHERE sess->>'userId' IN (SELECT id::text FROM users WHERE email LIKE $1)",
    [pattern],
  );
  await db.query('DELETE FROM users WHERE email LIKE $1', [pattern]);
}

export function uniquePrefix() {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
