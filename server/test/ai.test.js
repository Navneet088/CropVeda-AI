import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import {
  buildPrompt,
  buildRulesExplanation,
  createAiService,
  parseExplanation,
} from '../src/services/ai.js';
import { SOIL_KNOWLEDGE, cropNote, fertilizerNote, soilNote } from '../src/services/agronomyKnowledge.js';
import { parsePlantDiseaseLabel, plantDiseaseGuide } from '../src/services/plantDiseaseKnowledge.js';
import { checkSoilHealth } from '../src/services/soilHealth.js';

const BASE_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  SESSION_SECRET: 's'.repeat(40),
  ML_INTERNAL_TOKEN: 't'.repeat(24),
};

const SOIL_CONTEXT = {
  soilType: 'Black Soil',
  confidence: 0.82,
  probabilities: [
    { soilType: 'Black Soil', probability: 0.82 },
    { soilType: 'Cinder Soil', probability: 0.07 },
    { soilType: 'Laterite Soil', probability: 0.05 },
    { soilType: 'Peat Soil', probability: 0.04 },
    { soilType: 'Yellow Soil', probability: 0.02 },
  ],
  knowledge: soilNote('Black Soil'),
};

const CROP_CONTEXT = {
  soilType: 'Black Soil',
  topCrops: [
    { crop: 'cotton', label: 'Cotton', probability: 0.71, note: cropNote('cotton') },
    { crop: 'maize', label: 'Maize', probability: 0.12, note: cropNote('maize') },
    { crop: 'rice', label: 'Rice', probability: 0.07, note: cropNote('rice') },
    { crop: 'mungbean', label: 'Mung Bean', probability: 0.05, note: cropNote('mungbean') },
    { crop: 'blackgram', label: 'Black Gram', probability: 0.03, note: cropNote('blackgram') },
  ],
  inputs: { nitrogen: 90, phosphorus: 42, potassium: 43, temperature: 26, humidity: 80, ph: 6.5, rainfall: 200 },
};

const FERTILIZER_INPUTS = {
  soilType: 'Loamy',
  soilPh: 6.5,
  moisture: 45,
  organicCarbon: 0.7,
  electricalConductivity: 1.2,
  nitrogen: 90,
  phosphorus: 42,
  potassium: 43,
  temperature: 26,
  humidity: 80,
  rainfall: 200,
  cropType: 'Cotton',
  growthStage: 'Flowering',
  season: 'Kharif',
  irrigationType: 'Drip',
  previousCrop: 'Maize',
  region: 'West',
  fertilizerUsedLastSeason: 120,
  yieldLastSeason: 24,
};

const FERTILIZER_CONTEXT = {
  soilType: 'Black Soil',
  recommendedCrop: 'Cotton',
  topFertilizers: [
    { fertilizer: 'DAP', probability: 0.66 },
    { fertilizer: 'NPK', probability: 0.14 },
    { fertilizer: 'Urea', probability: 0.08 },
  ],
  topFeatures: [
    { feature: 'soilPh', shapValue: 0.42 },
    { feature: 'nitrogen', shapValue: 0.31 },
    { feature: 'organicCarbon', shapValue: -0.18 },
  ],
  health: checkSoilHealth({
    nitrogen: FERTILIZER_INPUTS.nitrogen,
    phosphorus: FERTILIZER_INPUTS.phosphorus,
    potassium: FERTILIZER_INPUTS.potassium,
    ph: FERTILIZER_INPUTS.soilPh,
    organicCarbon: FERTILIZER_INPUTS.organicCarbon,
    moisture: FERTILIZER_INPUTS.moisture,
    electricalConductivity: FERTILIZER_INPUTS.electricalConductivity,
  }),
  inputs: FERTILIZER_INPUTS,
  knowledge: {
    fertilizer: fertilizerNote('DAP'),
  },
};

const PLANT_PREDICTIONS = [
  ['Tomato___Early_Blight', 0.912],
  ['Tomato___Late_Blight', 0.043],
  ['Tomato___Septoria_Leaf_Spot', 0.021],
  ['Tomato___Target_Spot', 0.012],
  ['Tomato___Leaf_Mold', 0.006],
].map(([label, probability]) => {
  const parsed = parsePlantDiseaseLabel(label);
  return {
    label: parsed.label,
    crop: parsed.crop,
    condition: parsed.condition,
    healthy: parsed.healthy,
    probability,
  };
});

const PLANT_CONTEXT = {
  crop: 'Tomato',
  condition: 'Early Blight',
  healthy: false,
  label: 'Tomato___Early_Blight',
  confidence: 0.912,
  predictions: PLANT_PREDICTIONS,
  guide: plantDiseaseGuide('Tomato___Early_Blight'),
};

const HEALTHY_PLANT_CONTEXT = {
  crop: 'Potato',
  condition: 'Healthy',
  healthy: true,
  label: 'Potato___Healthy',
  confidence: 0.94,
  predictions: [
    { label: 'Potato___Healthy', crop: 'Potato', condition: 'Healthy', healthy: true, probability: 0.94 },
    { label: 'Potato___Early_Blight', crop: 'Potato', condition: 'Early Blight', healthy: false, probability: 0.04 },
  ],
  guide: plantDiseaseGuide('Potato___Healthy'),
};

const VALID_HI = {
  title: 'आपकी मिट्टी काली मिट्टी निकली',
  summary: 'फोटो मॉडल को काफ़ी भरोसा है कि यह काली मिट्टी है। इसे शुरुआती आधार मानें, लैब रिपोर्ट नहीं।',
  sections: [
    { heading: 'यह मिट्टी क्या दर्शाती है', body: 'काली मिट्टी पानी अच्छी तरह रोकती है और चिकनी मिट्टी के खनिजों से भरपूर होती है।' },
    { heading: 'देखभाल और सावधानी', body: 'ज़मीन बहुत गीली हो तो उसमें जुताई न करें।' },
  ],
  actions: ['फसल वाले चरण पर आगे बढ़ें।', 'स्थानीय कृषि अधिकारी से पुष्टि करें।'],
};

const VALID_EXPLANATION = {
  title: 'Your soil read as Black Soil',
  summary: 'The photo model is fairly sure this is Black Soil. Use it as a starting point, not a lab report.',
  sections: [
    { heading: 'What this soil means', body: 'Black Soil holds moisture well and is rich in clay minerals.' },
    { heading: 'Care and caution', body: 'Avoid working the field when it is too wet.' },
  ],
  actions: ['Continue to the crop step.', 'Confirm with a local agriculture officer.'],
  translations: { hi: VALID_HI },
};

const VALID_HI_MEDICINES = [
  {
    purpose: 'पत्तियों पर झुलसा रोग फैलने से रोकता है।',
    howToUse: 'दिन के ठंडे समय में लेबल पर लिखी मात्रा का छिड़काव करें और पत्तियों के दोनों तरफ अच्छी तरह छिड़कें।',
    safety: 'छिड़काव के समय दस्ताने, मास्क और पूरी बाजू के कपड़े पहनें और पानी के स्रोतों से दूर रखें।',
  },
  {
    purpose: 'जीवाणु जनित धब्बों को फैलने से रोकता है।',
    howToUse: 'ठंडे समय में लेबल की मात्रा का छिड़काव करें और अगला छिड़काव बताए अंतराल पर करें।',
    safety: 'दस्ताने और मास्क पहनें तथा छिड़काव के बाद हाथ-मुंह धोएं।',
  },
  {
    purpose: 'कवक जनित रोग के फैलाव को नियंत्रित करता है।',
    howToUse: 'लेबल पर लिखी मात्रा का पालन करें, पत्तियों को अच्छी तरह ढकें और सक्रिय तत्व बदलते रहें।',
    safety: 'सुरक्षा कपड़े पहनें और बच्चों व पशुओं को छिड़काव के समय दूर रखें।',
  },
];

function jsonResponse(content, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ choices: [{ message: { content } }] }),
  };
}

describe('rules explanations', () => {
  test('soil rules produce a complete explanation with fallback reason', () => {
    const result = buildRulesExplanation('soil', SOIL_CONTEXT, { fallbackReason: 'not_configured' });
    assert.equal(result.source, 'rules');
    assert.equal(result.fallbackReason, 'not_configured');
    assert.equal(result.provider, 'CropVeda AI agronomy rules');
    assert.ok(result.generatedAt);
    assert.match(result.title, /Black Soil/);
    assert.match(result.summary, /82\.0%/);
    assert.equal(result.sections.length, 4);
    assert.deepEqual(
      result.sections.map((section) => section.heading),
      ['What this soil means', 'Crops that suit this soil', 'Reading the Grad-CAM', 'Care and caution'],
    );
    assert.ok(result.actions.length >= 2);
    assert.equal(SOIL_KNOWLEDGE['Black Soil'].bestCrops.length > 0, true);
  });

  test('crop rules describe the top crop, scores and inputs', () => {
    const result = buildRulesExplanation('crop', CROP_CONTEXT);
    assert.equal(result.source, 'rules');
    assert.equal(result.fallbackReason, undefined);
    assert.match(result.title, /Black Soil/);
    assert.match(result.summary, /Cotton/);
    assert.match(result.summary, /71\.0%/);
    assert.match(result.summary, /not guaranteed yields/);
    const why = result.sections[0].body;
    assert.match(why, /N 90 kg\/ha/);
    assert.match(why, /pH 6\.5/);
    assert.match(why, /200 mm rainfall/i);
    assert.match(result.sections[1].body, /Mung Bean/);
    assert.match(result.sections[1].body, /Black Gram/);
  });

  test('crop rules handle a close race between the top two crops', () => {
    const close = {
      ...CROP_CONTEXT,
      topCrops: [
        { ...CROP_CONTEXT.topCrops[0], probability: 0.41 },
        { ...CROP_CONTEXT.topCrops[1], probability: 0.37 },
        ...CROP_CONTEXT.topCrops.slice(2),
      ],
    };
    const result = buildRulesExplanation('crop', close);
    assert.match(result.sections[0].body, /narrow \(4\.0%\)/);
  });

  test('fertilizer rules explain the deficiency check, SHAP drivers and safety', () => {
    const result = buildRulesExplanation('fertilizer', FERTILIZER_CONTEXT);
    assert.equal(result.source, 'rules');
    assert.match(result.title, /Good soil health: DAP recommended/);
    assert.match(result.summary, /79\.29\/100 \(Good\)/);
    assert.match(result.summary, /2 parameters needing attention/);
    assert.match(result.sections[0].body, /Nitrogen is low/);
    assert.match(result.sections[0].body, /Potassium is low/);
    assert.match(result.sections[1].body, /DAP/);
    assert.match(result.sections[2].body, /soilPh/);
    assert.match(result.sections[3].body, /local agriculture officer/);
  });

  test('fertilizer rules handle a healthy field with no deficiencies', () => {
    const healthy = {
      ...FERTILIZER_CONTEXT,
      health: checkSoilHealth({
        nitrogen: 600,
        phosphorus: 40,
        potassium: 300,
        ph: 6.8,
        organicCarbon: 1.2,
        moisture: 50,
        electricalConductivity: 1,
      }),
    };
    const result = buildRulesExplanation('fertilizer', healthy);
    assert.match(result.title, /Excellent soil health/);
    assert.match(result.summary, /no major deficiencies flagged/);
    assert.match(result.sections[0].body, /No major deficiencies were flagged/);
  });

  test('plant disease rules explain harm, remedies, medicine safety and next steps', () => {
    const result = buildRulesExplanation('plant_disease', PLANT_CONTEXT);
    assert.equal(result.source, 'rules');
    assert.match(result.title, /Early Blight on Tomato/);
    assert.match(result.summary, /Tomato/);
    assert.match(result.summary, /91\.2% confidence/);
    assert.equal(result.sections.length, 5);
    assert.deepEqual(
      result.sections.map((section) => section.heading),
      ['What the leaf shows', 'How it spreads', 'Immediate remedies', 'Medicine and how to use it', 'Before you act'],
    );
    assert.match(result.sections[0].body, /Tomato · Early Blight/);
    assert.match(result.sections[0].body, /dark brown spots/i);
    assert.match(result.sections[0].body, /fairly confident/);
    assert.match(result.sections[0].body, /lower yield and quality/);
    assert.match(result.sections[1].body, /soil and debris/i);
    assert.match(result.sections[2].body, /Rotate with non-host crops/);
    assert.match(result.sections[3].body, /cannot be named from this offline guide/);
    assert.match(result.sections[3].body, /dose printed on the label/);
    assert.match(result.sections[3].body, /waiting period/);
    assert.match(result.sections[4].body, /single leaf photo/);
    assert.match(result.sections[4].body, /local agriculture officer/);
    assert.equal(result.medicines, undefined);
    assert.ok(result.actions.length >= 2);
    assert.ok(result.actions.some((action) => /local agriculture officer/.test(action)));
  });

  test('plant disease rules handle healthy leaves and moderate confidence', () => {
    const healthy = buildRulesExplanation('plant_disease', HEALTHY_PLANT_CONTEXT);
    assert.match(healthy.title, /Potato leaf looks healthy/);
    assert.match(healthy.summary, /reads this Potato leaf as healthy with 94\.0% confidence/);
    assert.match(healthy.sections[0].body, /Potato · Healthy is the top match \(94\.0%\)/);
    assert.match(healthy.sections[0].body, /No loss is expected/);
    assert.match(healthy.sections[1].body, /not a source of infection/);
    assert.match(healthy.sections[3].body, /No medicine is needed for a healthy leaf/);
    assert.equal(healthy.actions.length, 3);

    const unsure = buildRulesExplanation('plant_disease', {
      ...PLANT_CONTEXT,
      confidence: 0.48,
      predictions: [
        { ...PLANT_PREDICTIONS[0], probability: 0.48 },
        { ...PLANT_PREDICTIONS[1], probability: 0.31 },
        ...PLANT_PREDICTIONS.slice(2),
      ],
    });
    assert.match(unsure.sections[0].body, /only moderately confident/);
    assert.match(unsure.sections[0].body, /Tomato Late Blight \(31\.0%\)/);
    assert.match(unsure.sections[4].body, /confidence is moderate/i);
  });

  test('rules explanations include a complete Hindi block for all five stages', () => {
    const cases = [
      ['soil', SOIL_CONTEXT, 4],
      ['crop', CROP_CONTEXT, 4],
      ['fertilizer', FERTILIZER_CONTEXT, 4],
      ['weather', {
        location: 'Nashik',
        current: { condition: 'Partly cloudy', temperatureC: 29, feelsLikeC: 31, humidity: 64, windKmh: 9, rainChancePercent: 20 },
        today: { maxC: 32, minC: 21, condition: 'Partly cloudy', rainChancePercent: 30 },
        rainOutlook: { maxProbability: 35, totalMm: 0, firstRain: null },
        next24h: { minTempC: 21, maxTempC: 32, maxGustKmh: 18 },
        nextDays: [{ date: '2026-12-31', condition: 'Light rain', maxC: 30, minC: 20, rainChancePercent: 55 }],
        advisories: [{
          title: 'Calm window for spraying',
          titleHi: 'छिड़काव के लिए शांत समय',
          action: 'Spray in the cooler morning or evening hours.',
          actionHi: 'सुबह या शाम के ठंडे समय में छिड़काव करें।',
          window: 'Next 6 hours',
          windowHi: 'अगले 6 घंटे',
        }],
        officialAlerts: [],
      }, 4],
      ['plant_disease', PLANT_CONTEXT, 5],
    ];
    for (const [stage, context, sectionCount] of cases) {
      const result = buildRulesExplanation(stage, context);
      const hi = result.translations?.hi;
      assert.ok(hi, `${stage} rules must include translations.hi`);
      assert.ok(hi.title.length >= 3, `${stage} hi title`);
      assert.ok(hi.summary.length >= 20, `${stage} hi summary`);
      assert.equal(hi.sections.length, sectionCount, `${stage} hi section count`);
      assert.equal(hi.sections.length, result.sections.length, `${stage} hi aligns with English sections`);
      assert.equal(hi.actions.length, result.actions.length, `${stage} hi actions align`);
      assert.match(hi.title + hi.summary + hi.sections.map((section) => section.body).join(' '), /[\u0900-\u097F]/, `${stage} hi uses Devanagari`);
      assert.equal(hi.medicines, undefined, `${stage} rules hi has no medicine cards`);
    }

    const soilHi = buildRulesExplanation('soil', SOIL_CONTEXT).translations.hi;
    assert.match(soilHi.title, /काली मिट्टी/);
    assert.match(soilHi.summary, /82\.0%/);
    const cropHi = buildRulesExplanation('crop', CROP_CONTEXT).translations.hi;
    assert.match(cropHi.sections[0].body, /कपास/);
    const fertHi = buildRulesExplanation('fertilizer', FERTILIZER_CONTEXT).translations.hi;
    assert.match(fertHi.title, /मिट्टी स्वास्थ्य अच्छा/);
    assert.match(fertHi.summary, /79\.29\/100/);
    const weatherHi = buildRulesExplanation('weather', cases[3][1]).translations.hi;
    assert.match(weatherHi.sections[2].body, /छिड़काव के लिए शांत समय/);
    const plantHi = buildRulesExplanation('plant_disease', PLANT_CONTEXT).translations.hi;
    assert.match(plantHi.title, /टमाटर|Tomato/);
    assert.match(plantHi.sections[3].body, /लेबल/);
  });

  test('unknown stages throw', () => {
    assert.throws(() => buildRulesExplanation('pest', SOIL_CONTEXT), /Unknown explanation stage/);
    assert.throws(() => buildPrompt('pest', SOIL_CONTEXT), /Unknown explanation stage/);
  });
});

describe('prompt and parsing', () => {
  test('buildPrompt embeds the stage task and the data payload', () => {
    const prompt = buildPrompt('soil', SOIL_CONTEXT);
    assert.match(prompt, /Soil Health Type page/);
    assert.match(prompt, /"soilType": "Black Soil"/);
    assert.match(prompt, /Return ONLY one JSON object/);
    assert.match(buildPrompt('crop', CROP_CONTEXT), /Crop Recommendation page/);
    assert.match(buildPrompt('fertilizer', FERTILIZER_CONTEXT), /Fertilizer Recommendation/);
    const plantPrompt = buildPrompt('plant_disease', PLANT_CONTEXT);
    assert.match(plantPrompt, /AI crop care guide/);
    assert.match(plantPrompt, /"condition": "Early Blight"/);
    assert.match(plantPrompt, /"label": "Tomato___Early_Blight"/);
    assert.match(plantPrompt, /local agriculture officer/);
    assert.match(plantPrompt, /"medicines"/);
    assert.match(plantPrompt, /active ingredients/i);
    assert.match(plantPrompt, /Never use brand or trade names/);
    assert.match(plantPrompt, /Never write an exact numeric dose/);
    assert.match(plantPrompt, /dose printed on the product label/);
    assert.match(plantPrompt, /"medicines":\[\] and say clearly that no medicine is needed/);
    assert.doesNotMatch(plantPrompt, /Never invent test values, yields, prices, pesticide names/);
    // Other stages keep the stricter no-pesticide-names instruction.
    assert.match(buildPrompt('soil', SOIL_CONTEXT), /Never invent test values, yields, prices, pesticide names or exact chemical doses/);
    // Every prompt asks for the Hindi block alongside English.
    assert.match(buildPrompt('soil', SOIL_CONTEXT), /"translations":\{"hi"/);
    assert.match(buildPrompt('crop', CROP_CONTEXT), /translations\.hi/);
    assert.match(buildPrompt('fertilizer', FERTILIZER_CONTEXT), /Hindi \(Devanagari\)/);
    assert.match(buildPrompt('weather', { location: 'Nashik' }), /titleHi/);
    assert.match(plantPrompt, /"translations":\{"hi":\{"title"/);
    assert.match(plantPrompt, /translations\.hi\.medicines/);
  });

  test('parseExplanation accepts plain and fenced JSON with the Hindi block', () => {
    const meta = { provider: 'test-model', generatedAt: '2026-12-29T00:00:00.000Z' };
    const parsed = parseExplanation(JSON.stringify(VALID_EXPLANATION), meta);
    assert.equal(parsed.source, 'ai');
    assert.equal(parsed.provider, 'test-model');
    assert.equal(parsed.generatedAt, meta.generatedAt);
    assert.equal(parsed.sections.length, 2);
    assert.deepEqual(parsed.actions, VALID_EXPLANATION.actions);
    assert.deepEqual(parsed.translations.hi, VALID_HI);

    const fenced = `Here you go:\n\`\`\`json\n${JSON.stringify(VALID_EXPLANATION)}\n\`\`\``;
    const fromFence = parseExplanation(fenced, meta);
    assert.equal(fromFence.title, VALID_EXPLANATION.title);
    assert.equal(fromFence.translations.hi.title, VALID_HI.title);
  });

  test('parseExplanation rejects incomplete, unsafe or non-bilingual payloads', () => {
    const meta = { provider: 'test-model', generatedAt: '2026-12-29T00:00:00.000Z' };
    assert.equal(parseExplanation('not json at all', meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, sections: [] }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, sections: [VALID_EXPLANATION.sections[0]] }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, actions: [] }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, title: '' }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, summary: 'Too short.' }), meta), null);
    assert.equal(parseExplanation(123, meta), null);

    // Missing or malformed Hindi block is rejected like any other schema error.
    const { translations: _dropped, ...englishOnly } = VALID_EXPLANATION;
    assert.equal(parseExplanation(JSON.stringify(englishOnly), meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, translations: {} }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, translations: { hi: 'Hindi text' } }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, title: '' } },
    }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, summary: 'छोटा।' } },
    }), meta), null);
    // One section or action short / too many: arrays must mirror the English side.
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, sections: [VALID_HI.sections[0]] } },
    }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, sections: [...VALID_HI.sections, { heading: 'तीन', body: 'यह तीसरा हिस्सा है जो अंग्रेज़ी में नहीं है।' }] } },
    }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, sections: [{ heading: '', body: VALID_HI.sections[0].body }, VALID_HI.sections[1]] } },
    }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, actions: [VALID_HI.actions[0]] } },
    }), meta), null);
    assert.equal(parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      translations: { hi: { ...VALID_HI, actions: [...VALID_HI.actions, 'एक और काम करें।'] } },
    }), meta), null);
  });

  test('parseExplanation rejects a Hindi medicine block that does not match or names a numeric dose', () => {
    const meta = { provider: 'test-model', generatedAt: '2026-12-29T00:00:00.000Z' };
    const medicines = [{
      name: 'Mancozeb 75% WP',
      type: 'Fungicide',
      purpose: 'Protects leaves against early blight spread.',
      howToUse: 'Spray in the cool part of the day using the dose printed on the product label.',
      safety: 'Wear gloves, a mask and full sleeves while spraying.',
    }];
    const base = { ...VALID_EXPLANATION, medicines };
    const withHi = (hiMedicines) => JSON.stringify({
      ...base,
      translations: { hi: { ...VALID_HI, medicines: hiMedicines } },
    });

    assert.equal(parseExplanation(withHi([VALID_HI_MEDICINES[0]]), meta).translations.hi.medicines.length, 1);
    assert.equal(parseExplanation(withHi(undefined), meta), null);
    assert.equal(parseExplanation(withHi([]), meta), null);
    assert.equal(parseExplanation(withHi([VALID_HI_MEDICINES[0], VALID_HI_MEDICINES[1]]), meta), null);
    assert.equal(parseExplanation(withHi([{ ...VALID_HI_MEDICINES[0], purpose: 'रोग' }]), meta), null);
    assert.equal(parseExplanation(withHi([{ ...VALID_HI_MEDICINES[0], howToUse: 'करें।' }]), meta), null);
    assert.equal(parseExplanation(withHi([{
      ...VALID_HI_MEDICINES[0],
      howToUse: 'पानी में 2 ग्राम मिलाकर प्रति लीटर छिड़काव करें और लेबल मानें।',
    }]), meta), null);
    assert.equal(parseExplanation(withHi([{
      ...VALID_HI_MEDICINES[0],
      howToUse: 'Mix 2 g per litre of water and spray on both leaf surfaces.',
    }]), meta), null);
  });

  test('parseExplanation cleans text, caps lengths and drops empty entries', () => {
    const meta = { provider: 'test-model', generatedAt: '2026-12-29T00:00:00.000Z' };
    const noisy = {
      title: '  A\u0000 title\twith   spaces  ',
      summary: `${'Long summary text. '.repeat(80)}`,
      sections: [
        { heading: 'One', body: 'Body one is long enough.' },
        { heading: 'Two', body: 'Body two is long enough.' },
        { heading: '', body: 'No heading so dropped.' },
        { heading: 'Three', body: 'short' },
        { heading: 'Four', body: 'Body four is long enough.' },
        { heading: 'Five', body: 'Body five is long enough.' },
      ],
      actions: ['Do one good thing.', '', 'x', 'Do another good thing.', 'Third.', 'Fourth.', 'Fifth.', 'Sixth.'],
      translations: {
        hi: {
          title: '  एक साफ़ शीर्षक  ',
          summary: 'यह हिंदी सारांश पर्याप्त लंबा है ताकि यह जांच पूरी कर सके।',
          sections: [
            { heading: 'एक', body: 'यह पहला हिंदी अनुच्छेद है जो पर्याप्त लंबा है।' },
            { heading: 'दो', body: 'यह दूसरा हिंदी अनुच्छेद है जो पर्याप्त लंबा है।' },
            { heading: 'तीन', body: 'यह तीसरा हिंदी अनुच्छेद है जो पर्याप्त लंबा है।' },
          ],
          actions: ['पहला काम करें।', 'दूसरा काम करें।', 'तीसरा काम करें।', 'चौथा काम करें।', 'पांचवां काम करें।'],
        },
      },
    };
    const parsed = parseExplanation(JSON.stringify(noisy), meta);
    assert.equal(parsed.title, 'A title with spaces');
    assert.ok(parsed.summary.length <= 900);
    // Only the first five sections are considered; the empty-heading and
    // too-short entries are dropped, leaving three.
    assert.equal(parsed.sections.length, 3);
    assert.deepEqual(parsed.sections.map((section) => section.heading), ['One', 'Two', 'Four']);
    assert.equal(parsed.actions.length, 5);
    assert.equal(parsed.actions[0], 'Do one good thing.');
    assert.equal(parsed.medicines, undefined);
    assert.equal(parsed.translations.hi.title, 'एक साफ़ शीर्षक');
    assert.equal(parsed.translations.hi.sections.length, 3);
    assert.equal(parsed.translations.hi.actions.length, 5);
  });

  test('parseExplanation validates optional medicine cards for plant guides and accepts field aliases', () => {
    const meta = { provider: 'openai/gpt-oss-120b', generatedAt: '2026-12-30T00:00:00.000Z' };
    const payload = {
      ...VALID_EXPLANATION,
      medicines: [
        {
          name: '  Mancozeb 75% WP ',
          type: 'Fungicide',
          purpose: 'Protects leaves against early blight spread.',
          howToUse: 'Spray in the cool part of the day using the dose printed on the product label.',
          safety: 'Wear gloves, a mask and full sleeves while spraying.',
        },
        {
          activeIngredient: 'Copper oxychloride 50% WP',
          category: 'bactericide',
          whatItDoes: 'Protects pepper leaves against bacterial spot spread.',
          how_to_apply: 'Spray in the cool part of the day using the label dose and cover both leaf sides.',
          security: 'Wear gloves and a mask and keep away from water bodies.',
        },
        { name: 'Bad', type: 'Fungicide', purpose: 'short', howToUse: 'short', safety: 'short' },
        { name: 'Copper oxychloride 50% WP', type: 'Fungicide' },
      ],
      translations: { hi: { ...VALID_HI, medicines: VALID_HI_MEDICINES.slice(0, 2) } },
    };
    const parsed = parseExplanation(JSON.stringify(payload), meta);
    assert.equal(parsed.medicines.length, 2);
    assert.equal(parsed.medicines[0].name, 'Mancozeb 75% WP');
    assert.equal(parsed.medicines[0].howToUse, payload.medicines[0].howToUse);
    assert.deepEqual(parsed.medicines[1], {
      name: 'Copper oxychloride 50% WP',
      type: 'Bactericide',
      purpose: 'Protects pepper leaves against bacterial spot spread.',
      howToUse: 'Spray in the cool part of the day using the label dose and cover both leaf sides.',
      safety: 'Wear gloves and a mask and keep away from water bodies.',
    });
    // Hindi medicine entries carry only purpose/howToUse/safety and stay aligned by index.
    assert.equal(parsed.translations.hi.medicines.length, 2);
    assert.deepEqual(Object.keys(parsed.translations.hi.medicines[0]).sort(), ['howToUse', 'purpose', 'safety']);

    const capped = parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      medicines: Array.from({ length: 6 }, (_, index) => ({
        name: `Active ingredient ${index} WP`,
        type: 'Fungicide',
        purpose: 'Controls the leaf disease described in the guide.',
        howToUse: `Use the dose printed on the label and rotate modes of action. Item ${index}.`,
        safety: 'Wear protective clothing and keep away from water bodies.',
      })),
      translations: { hi: { ...VALID_HI, medicines: VALID_HI_MEDICINES } },
    }), meta);
    assert.equal(capped.medicines.length, 3);
    assert.equal(capped.translations.hi.medicines.length, 3);

    const none = parseExplanation(JSON.stringify({ ...VALID_EXPLANATION, medicines: [] }), meta);
    assert.equal(none.medicines, undefined);
  });

  test('parseExplanation drops banned medicines, numeric doses and unknown medicine types', () => {
    const meta = { provider: 'openai/gpt-oss-120b', generatedAt: '2026-12-30T00:00:00.000Z' };
    const base = {
      type: 'fungicide',
      purpose: 'Controls early blight on tomato leaves.',
      howToUse: 'Spray in the cool part of the day and follow the label dose and waiting period.',
      safety: 'Wear gloves, a mask and full sleeves while spraying.',
    };
    const parsed = parseExplanation(JSON.stringify({
      ...VALID_EXPLANATION,
      medicines: [
        { ...base, name: 'Endosulfan 35% EC' },
        { ...base, name: 'Mancozeb 75% WP', howToUse: 'Mix 2 g per litre of water and spray on leaves.' },
        { ...base, name: 'Copper oxychloride 50% WP', howToUse: 'Mix 500 ml/acre in water and spray evenly.' },
        { ...base, name: 'Neem oil 1500 ppm', type: 'Botanical spray' },
        { ...base, name: 'Mystery mix', type: 'Fertilizer' },
        { ...base, name: 'Chlorothalonil 75% WP', howToUse: 'Spray at first signs and repeat after 10 days at the label dose.' },
      ],
      // Two English cards survive the safety filters, so the Hindi block must carry two too.
      translations: { hi: { ...VALID_HI, medicines: VALID_HI_MEDICINES.slice(0, 2) } },
    }), meta);
    assert.equal(parsed.medicines.length, 2);
    assert.equal(parsed.translations.hi.medicines.length, 2);
    assert.deepEqual(parsed.medicines.map((item) => item.name), ['Neem oil 1500 ppm', 'Chlorothalonil 75% WP']);
    assert.deepEqual(parsed.medicines.map((item) => item.type), ['Bio-pesticide', 'Fungicide']);
  });
});

describe('createAiService', () => {
  test('falls back to rules when no provider is configured', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: '',
      GROQ_API_KEY: '',
      GEMINI_API_KEY: '',
      SARVAM_API_KEY: '',
    });
    const service = createAiService({ config, fetchImpl: async () => { throw new Error('should not be called'); } });
    assert.equal(service.provider, 'rules');
    assert.equal(service.model, 'rules');
    assert.deepEqual(service.providers, []);
    const result = await service.generate('soil', SOIL_CONTEXT);
    assert.equal(result.source, 'rules');
    assert.equal(result.fallbackReason, 'not_configured');
    assert.equal(result.sections.length, 4);
  });

  test('calls the OpenAI-compatible endpoint and returns the parsed explanation', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: 'test-openai-key',
      LLM_MODEL: 'gpt-test',
      LLM_BASE_URL: 'https://llm.example.test/v1/',
    });
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({ config, fetchImpl });
    assert.equal(service.provider, 'openai');
    const result = await service.generate('soil', SOIL_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(result.provider, 'gpt-test');
    assert.equal(result.title, VALID_EXPLANATION.title);
    assert.equal(result.fallbackReason, undefined);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://llm.example.test/v1/chat/completions');
    assert.equal(requests[0].options.headers.Authorization, 'Bearer test-openai-key');
    assert.equal(requests[0].body.model, 'gpt-test');
    assert.equal(requests[0].body.max_tokens, 2200);
    assert.deepEqual(requests[0].body.response_format, { type: 'json_object' });
    assert.match(requests[0].body.messages[1].content, /Black Soil/);
    assert.match(requests[0].body.messages[1].content, /translations/);
  });

  test('calls Sarvam chat completions with its subscription header', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: '',
      SARVAM_API_KEY: 'test-sarvam-key',
    });
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({ config, fetchImpl });
    assert.equal(service.provider, 'sarvam');
    const result = await service.generate('soil', SOIL_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(result.provider, 'sarvam-105b');
    assert.equal(requests[0].url, 'https://api.sarvam.ai/v1/chat/completions');
    assert.equal(requests[0].options.headers['api-subscription-key'], 'test-sarvam-key');
    assert.equal(requests[0].body.model, 'sarvam-105b');
    assert.equal(requests[0].body.reasoning_effort, null);
    assert.deepEqual(requests[0].body.response_format, { type: 'json_object' });
  });

  test('calls Groq chat completions with a reasoning model and low effort', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: '',
      GROQ_API_KEY: 'test-groq-key',
      GEMINI_API_KEY: '',
      SARVAM_API_KEY: '',
    });
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({ config, fetchImpl });
    assert.equal(service.provider, 'groq');
    assert.equal(service.model, 'openai/gpt-oss-120b');
    assert.deepEqual(service.providers, ['groq']);
    const result = await service.generate('plant_disease', PLANT_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(result.provider, 'openai/gpt-oss-120b');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(requests[0].options.headers.Authorization, 'Bearer test-groq-key');
    assert.equal(requests[0].body.model, 'openai/gpt-oss-120b');
    assert.equal(requests[0].body.reasoning_effort, 'low');
    assert.equal(requests[0].body.max_tokens, 4800);
    assert.deepEqual(requests[0].body.response_format, { type: 'json_object' });
    assert.match(requests[0].body.messages[1].content, /AI crop care guide/);
  });

  test('calls Gemini through its OpenAI-compatible endpoint', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: '',
      GROQ_API_KEY: '',
      Gemini_API_Key: 'test-gemini-key',
      SARVAM_API_KEY: '',
    });
    const requests = [];
    const fetchImpl = async (url, options) => {
      requests.push({ url, options, body: JSON.parse(options.body) });
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({ config, fetchImpl });
    assert.equal(service.provider, 'gemini');
    assert.equal(service.model, 'gemini-2.5-flash');
    const result = await service.generate('plant_disease', PLANT_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(result.provider, 'gemini-2.5-flash');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    assert.equal(requests[0].options.headers.Authorization, 'Bearer test-gemini-key');
    assert.equal(requests[0].body.model, 'gemini-2.5-flash');
    assert.equal(requests[0].body.reasoning_effort, undefined);
    assert.deepEqual(requests[0].body.response_format, { type: 'json_object' });
  });

  test('fails over from Groq to Gemini when the first provider errors or returns invalid JSON', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: '',
      GROQ_API_KEY: 'test-groq-key',
      GEMINI_API_KEY: 'test-gemini-key',
      SARVAM_API_KEY: '',
    });
    const urls = [];
    const errors = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      if (url.includes('api.groq.com')) return jsonResponse('not json at all', 200);
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({
      config,
      fetchImpl,
      logger: { warn: (payload) => errors.push(payload) },
    });
    assert.equal(service.provider, 'groq');
    assert.deepEqual(service.providers, ['groq', 'gemini']);
    const result = await service.generate('plant_disease', PLANT_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(result.provider, 'gemini-2.5-flash');
    // Two attempts on Groq (with the corrective retry), then one on Gemini.
    assert.equal(urls.length, 3);
    assert.match(urls[0], /api\.groq\.com/);
    assert.match(urls[1], /api\.groq\.com/);
    assert.match(urls[2], /generativelanguage\.googleapis\.com/);
    assert.equal(errors.some((entry) => entry.fallbackReason === 'invalid_response' && entry.provider === 'groq'), true);
    assert.equal(JSON.stringify(errors).includes('test-groq-key'), false);
    assert.equal(JSON.stringify(errors).includes('test-gemini-key'), false);

    const httpUrls = [];
    const down = createAiService({
      config,
      fetchImpl: async (url) => {
        httpUrls.push(url);
        return jsonResponse('busy', 429);
      },
    });
    const fallback = await down.generate('plant_disease', PLANT_CONTEXT);
    assert.equal(fallback.source, 'rules');
    assert.equal(fallback.fallbackReason, 'provider_error');
    assert.equal(fallback.title.includes('Early Blight'), true);
    assert.equal(httpUrls.length, 2);
  });

  test('retries once without response_format when the provider rejects it', async () => {
    const config = loadConfig({ ...BASE_ENV, LLM_API_KEY: 'test-openai-key', LLM_MODEL: 'gpt-test' });
    const bodies = [];
    const fetchImpl = async (_url, options) => {
      const body = JSON.parse(options.body);
      bodies.push(body);
      if (bodies.length === 1) return jsonResponse('unsupported', 400);
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({ config, fetchImpl });
    const result = await service.generate('crop', CROP_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(bodies.length, 2);
    assert.ok(bodies[0].response_format);
    assert.equal(bodies[1].response_format, undefined);
  });

  test('retries once with a corrective instruction when the JSON misses the schema', async () => {
    const config = loadConfig({ ...BASE_ENV, LLM_API_KEY: 'test-openai-key', LLM_MODEL: 'gpt-test' });
    const bodies = [];
    const fetchImpl = async (_url, options) => {
      bodies.push(JSON.parse(options.body));
      if (bodies.length === 1) {
        // One section only: fails parseExplanation, triggers the retry.
        return jsonResponse(JSON.stringify({ ...VALID_EXPLANATION, sections: [VALID_EXPLANATION.sections[0]] }));
      }
      return jsonResponse(JSON.stringify(VALID_EXPLANATION));
    };
    const service = createAiService({ config, fetchImpl });
    const result = await service.generate('soil', SOIL_CONTEXT);
    assert.equal(result.source, 'ai');
    assert.equal(result.fallbackReason, undefined);
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].messages[1].content.includes('previous reply could not be used'), false);
    assert.match(bodies[1].messages[1].content, /previous reply could not be used/);
  });

  test('invalid JSON, HTTP errors and timeouts fall back to the agronomy guide', async () => {
    const config = loadConfig({ ...BASE_ENV, LLM_API_KEY: 'test-openai-key', LLM_MODEL: 'gpt-test' });

    const invalid = createAiService({ config, fetchImpl: async () => jsonResponse('this is not json') });
    const invalidResult = await invalid.generate('soil', SOIL_CONTEXT);
    assert.equal(invalidResult.source, 'rules');
    assert.equal(invalidResult.fallbackReason, 'invalid_response');

    const httpError = createAiService({ config, fetchImpl: async () => jsonResponse('server error', 500) });
    const httpResult = await httpError.generate('crop', CROP_CONTEXT);
    assert.equal(httpResult.source, 'rules');
    assert.equal(httpResult.fallbackReason, 'provider_error');

    const timeout = createAiService({
      config,
      fetchImpl: async () => {
        const error = new Error('The operation timed out.');
        error.name = 'TimeoutError';
        throw error;
      },
    });
    const timeoutResult = await timeout.generate('fertilizer', FERTILIZER_CONTEXT);
    assert.equal(timeoutResult.source, 'rules');
    assert.equal(timeoutResult.fallbackReason, 'timeout');

    const network = createAiService({
      config,
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const networkResult = await network.generate('soil', SOIL_CONTEXT);
    assert.equal(networkResult.source, 'rules');
    assert.equal(networkResult.fallbackReason, 'provider_error');
  });

  test('prompts never include farmer identity because contexts carry none', () => {
    const prompt = buildPrompt('fertilizer', FERTILIZER_CONTEXT);
    assert.equal(prompt.includes('@'), false);
    assert.equal(/farmer_name|fullName|email|farmName|location/i.test(prompt), false);
    const plantPrompt = buildPrompt('plant_disease', PLANT_CONTEXT);
    assert.equal(plantPrompt.includes('@'), false);
    assert.equal(/farmer_name|fullName|email|farmName|location/i.test(plantPrompt), false);
  });

  test('generate serves the plant_disease rules fallback when no provider is configured', async () => {
    const config = loadConfig({
      ...BASE_ENV,
      LLM_API_KEY: '',
      GROQ_API_KEY: '',
      GEMINI_API_KEY: '',
      SARVAM_API_KEY: '',
    });
    const service = createAiService({ config, fetchImpl: async () => { throw new Error('should not be called'); } });
    const result = await service.generate('plant_disease', PLANT_CONTEXT);
    assert.equal(result.source, 'rules');
    assert.equal(result.fallbackReason, 'not_configured');
    assert.match(result.title, /Early Blight on Tomato/);
  });
});
