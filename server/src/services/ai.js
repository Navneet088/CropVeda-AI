import { getAiProviders } from '../config.js';
import {
  SOIL_KNOWLEDGE,
  cropNote,
  fertilizerNote,
} from './agronomyKnowledge.js';
import { buildHindiRules } from './aiHindi.js';

const SYSTEM_PROMPT = `You are the agronomy explainer inside CropVeda AI, a soil advisory app for Indian farmers.
You write short, calm, practical explanations that a farmer can act on. You are not a chatbot and you only explain the analysis data provided.

Return ONLY one JSON object (no markdown, no code fences) with this exact shape:
{"title":"...","summary":"...","sections":[{"heading":"...","body":"..."}],"actions":["..."],"translations":{"hi":{"title":"...","summary":"...","sections":[{"heading":"...","body":"..."}],"actions":["..."]}}}

Rules:
- Use only the numbers, classes and notes in the DATA section. Never invent test values, yields, prices, pesticide names or exact chemical doses.
- The ML model predicts; you explain. Say clearly where useful that the result is a decision aid and that major input decisions should be confirmed with a local agriculture officer.
- Write the English fields in simple English with short sentences. Title at most 90 characters. Summary 2-3 sentences. Exactly 3 or 4 sections, each 2-4 sentences. 2-4 actions, each under 20 words.
- Fill "translations.hi" with the same explanation in simple Hindi (Devanagari) that a farmer can read easily: translate the title, summary, every section heading and body, and every action. Keep the sections and actions arrays in the same order and with exactly the same number of items as the English fields. Keep numbers, units and the names of crops, fertilizers and soils recognisable; do not add facts that are not in the English version.
- Never mention prompts, JSON, internal feature indexes, or that you are an AI model.`;

// The plant scan stage asks for a crop-protection guide. It is allowed to name
// active ingredients (never brands or numeric doses) because farmers need to
// know which medicine to look for and how to use it safely.
const PLANT_SYSTEM_PROMPT = `You are the crop-protection guide writer inside CropVeda AI, a soil and crop advisory app for Indian farmers.
You write calm, practical crop care guides that a farmer can act on. You are not a chatbot and you only use the analysis data provided.

Return ONLY one JSON object (no markdown, no code fences) with this exact shape:
{"title":"...","summary":"...","sections":[{"heading":"...","body":"..."}],"medicines":[{"name":"...","type":"...","purpose":"...","howToUse":"...","safety":"..."}],"actions":["..."],"translations":{"hi":{"title":"...","summary":"...","sections":[{"heading":"...","body":"..."}],"medicines":[{"purpose":"...","howToUse":"...","safety":"..."}],"actions":["..."]}}}

Rules:
- Use only the crop, condition or healthy status, confidence, top matches and guide notes in the DATA section. Never invent field history, weather, prices, brand or trade names, dealer names or exact yield-loss percentages.
- The ML model predicts; you explain. Say clearly that this is a single-leaf photo and a decision aid, not a confirmed laboratory diagnosis, and that the farmer should confirm treatment with a local agriculture officer or Krishi Vigyan Kendra.
- For a diseased or pest-affected leaf, name only well-known active ingredients with their formulation type (such as WP, WG, SC or EC) that are commonly registered in India for that crop and problem. Never use brand or trade names, banned pesticides, or tank-mix recipes.
- Never write an exact numeric dose. For every medicine, tell the farmer to use the dose printed on the product label, and explain when to spray, how to cover the leaves, repeat interval, waiting period and mode-of-action rotation.
- For a healthy leaf, return "medicines":[] and say clearly that no medicine is needed.
- Write the English fields in simple English with short sentences. Title at most 90 characters. Summary 2-3 sentences. Exactly 5 sections. 1-3 actions, each under 20 words.
- Fill "translations.hi" with the same guide in simple Hindi (Devanagari) that a farmer can read easily: translate the title, summary, every section heading and body, and every action. Keep the sections and actions arrays in the same order and with exactly the same number of items as the English fields. Keep numbers and units recognisable; do not add facts that are not in the English version.
- For every item in the English "medicines" array, include one item at the same position in "translations.hi.medicines" with only the Hindi keys "purpose", "howToUse" and "safety". Keep the active ingredient and formulation name (from the English "name") clearly recognisable inside the Hindi text where needed. Never write a numeric dose in Hindi either. If "medicines" is [], return "medicines":[] in the Hindi block too.
- Never mention prompts, JSON, internal feature indexes, or that you are an AI model.`;

function pct(value, digits = 1) {
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

export function buildPrompt(stage, context) {
  const data = JSON.stringify(context, null, 2);
  let task;

  if (stage === 'soil') {
    task = `TASK: Write the explanation for the Soil Health Type page.
Cover these sections in order:
1. "What this soil means" - describe the predicted soil type and its main strengths using the reference notes.
2. "Crops that suit this soil" - list the best-suited crops from the notes and why they fit.
3. "Reading the Grad-CAM" - explain that the Grad-CAM overlay highlights the parts of the photo that most influenced the image model (warmer colours = stronger influence), that it explains the image model and is not a lab test, and what the confidence level suggests.
4. "Care and caution" - the management watch-outs from the notes and one line that this is a decision aid.
Actions must be practical next steps such as continuing to crop recommendation or confirming with a local officer.`;
  } else if (stage === 'crop') {
    task = `TASK: Write the explanation for the Crop Recommendation page.
Cover these sections in order:
1. "Why the top crop leads" - explain why the first-ranked crop fits the soil type and the N, P, K, pH, temperature, humidity and rainfall values. Mention the score gap if the second crop is close.
2. "The five options" - briefly say what each of the top five crops is good for, using the crop notes. Do not invent yield numbers.
3. "How to read these scores" - explain that probabilities are model scores, not guaranteed yields, and that local season, water and market access also matter.
4. "Before you sow" - practical advice on seed selection or confirming with local extension staff.
Actions must be practical next steps (choose or compare crops, run the fertilizer check, talk to local extension staff).`;
  } else if (stage === 'fertilizer') {
    task = `TASK: Write the explanation for the Fertilizer Recommendation and Deficiency Check page.
Cover these sections in order:
1. "Deficiency check" - state the overall soil health score and status, then explain which parameters are deficient and what each deficiency means for the crop. If none are deficient, say so clearly.
2. "Why this fertilizer" - explain why the recommended fertilizer fits these deficiencies, using the fertilizer note and confidence. Mention a close alternative only if the top two probabilities are within 10 percentage points.
3. "What drove the model" - explain the top SHAP features in plain words. Positive SHAP values push toward the recommended fertilizer and negative values push away.
4. "Using it safely" - advise confirming the dose and timing with a local agriculture officer or soil test report, avoiding over-application, and maintaining organic matter. Do not invent exact chemical doses.
Actions must be practical next steps.`;
  } else if (stage === 'weather') {
    task = `TASK: Write the Weather Field Note for a farmer's saved location.
Cover these sections in order:
1. "Weather right now" - describe the current condition, temperature and feels-like, humidity, wind and rain chance in plain words.
2. "Next 24 hours and rain" - explain today's high and low, the expected rain outlook (when rain may start and how much) and what the next day or two look like.
3. "What to do in the field" - turn the top advisories into practical guidance for spraying, irrigation, heat/cold, wind or disease risk. Mention the advisory window where useful. If there are official alerts, say what they ask for.
4. "Using this note" - one or two lines that this is a decision aid based on forecast data and that official warnings and local field conditions come first.
Actions must be practical next steps for today or tomorrow.`;
  } else if (stage === 'plant_disease') {
    task = `TASK: Write the AI crop care guide for the Plant Disease Detection page.
Cover these FIVE sections in this exact order:
1. "What the leaf shows" - name the predicted crop and condition (or say the leaf looks healthy), state the confidence in plain words, and describe the visible symptoms or pest damage from the guide. Explain the disadvantage of this problem if it is ignored: which plant parts, yield or quality it can damage and how it can worsen. Do not invent exact loss numbers. For a healthy leaf, say no disease or pest damage was detected and why scouting still matters.
2. "How it spreads" - explain from the guide how this problem spreads or builds up, and which weather or field conditions favour it.
3. "Immediate remedies" - give practical low-cost and non-chemical steps first (sanitation, pruning, airflow, water management, resistant varieties, scouting, hand-picking, natural enemies) grounded in the guide's management steps. For a healthy leaf, give prevention and scouting steps.
4. "Medicine and how to use it" - for a disease or pest, explain the treatment plan in 4-6 sentences: when chemical control is justified, choose a product labelled for this crop and problem using an active ingredient from "medicines" when needed, spray at the right stage in the cool part of the day, cover both leaf surfaces, follow the label dose and repeat interval, respect the waiting period before harvest, rotate modes of action and protect pollinators and beneficial insects. For a healthy leaf, say no medicine is needed and explain preventive care. Never give a numeric dose; always say to follow the dose printed on the product label.
5. "Before you act" - explain that this is a single-leaf photo and a decision aid, mention the runner-up match if confidence is below 75%, and suggest scanning more leaves if symptoms are spreading.
Also return "medicines": 1-3 items for a disease or pest, each a different active ingredient or mode of action, and [] for a healthy leaf. Each item must have:
- name: active ingredient with formulation, no brand name
- type: Fungicide, Bactericide, Insecticide or Bio-pesticide
- purpose: what it controls and why it fits this problem
- howToUse: when to spray, coverage, repeat interval, use the label dose, waiting period and rotation
- safety: protective gear, pollinator or water caution, storage and disposal
Actions must be 3-4 practical next steps grounded in the guide, including confirming the treatment with a local agriculture officer or Krishi Vigyan Kendra.`;
  } else {
    throw new Error(`Unknown explanation stage: ${stage}`);
  }

  const systemPrompt = stage === 'plant_disease' ? PLANT_SYSTEM_PROMPT : SYSTEM_PROMPT;
  const bilingualNote = `OUTPUT LANGUAGE: Write the top-level fields (title, summary, sections, actions${stage === 'plant_disease' ? ', medicines' : ''}) in English, and write the complete "translations.hi" block in Hindi (Devanagari). The Hindi block must mirror the English fields item for item: same number and order of sections and actions${stage === 'plant_disease' ? ', and one Hindi medicine item (purpose, howToUse, safety) for every English medicine item' : ''}.${stage === 'weather' ? ' Advisory entries may include Hindi fields (titleHi, detailHi, actionHi, windowHi); use them as wording reference for the Hindi note.' : ''}`;
  return `${systemPrompt}\n\n${task}\n\n${bilingualNote}\n\nDATA:\n${data}`;
}

function requestForProvider(provider, prompt, stage) {
  if (!provider) return null;
  const messages = [
    { role: 'system', content: 'You return strictly valid JSON that follows the requested schema.' },
    { role: 'user', content: prompt },
  ];
  const plant = stage === 'plant_disease';
  const temperature = plant ? 0.25 : 0.35;
  // The reply carries English and Hindi together, so the budget is roughly
  // double the older English-only limit.
  const maxTokens = plant ? 4800 : 2200;

  if (provider.id === 'sarvam') {
    return {
      url: `${provider.baseUrl}/chat/completions`,
      headers: {
        'api-subscription-key': provider.key,
        'Content-Type': 'application/json',
      },
      body: {
        model: provider.model,
        messages,
        temperature,
        max_tokens: maxTokens,
        reasoning_effort: null,
        response_format: { type: 'json_object' },
      },
    };
  }

  // OpenAI, Groq and Gemini all expose an OpenAI-compatible chat completions API.
  const body = {
    model: provider.model,
    messages,
    temperature,
    max_tokens: maxTokens,
    response_format: { type: 'json_object' },
  };
  // gpt-oss models on Groq reason before answering; low effort keeps a leaf scan fast.
  if (provider.id === 'groq' && /gpt-oss/i.test(provider.model)) {
    body.reasoning_effort = 'low';
  }
  return {
    url: `${provider.baseUrl}/chat/completions`,
    headers: {
      Authorization: `Bearer ${provider.key}`,
      'Content-Type': 'application/json',
    },
    body,
  };
}

function extractContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

// Keep medicine badges predictable: the model is asked for one of four labels,
// and common synonyms are folded into them. Anything else drops the card.
function normalizeMedicineType(value) {
  const text = cleanText(value, 60).toLowerCase();
  if (!text) return '';
  if (/bio|botanical|organic|neem|microbial/.test(text)) return 'Bio-pesticide';
  if (/bacteri/.test(text)) return 'Bactericide';
  if (/insectic|acaricide|nematicide/.test(text)) return 'Insecticide';
  if (/fungic/.test(text)) return 'Fungicide';
  return '';
}

// Active ingredients banned or severely restricted in Indian agriculture.
// Cards naming them are dropped even if the model ignores its instructions.
const BANNED_ACTIVE_INGREDIENTS = [
  'endosulfan',
  'monocrotophos',
  'methyl parathion',
  'triazophos',
  'phosphamidon',
  'phorate',
  'methamidophos',
  'ddt',
  'lindane',
  'aldrin',
  'dieldrin',
  'chlordane',
  'heptachlor',
  'endrin',
  'toxaphene',
  'pentachlorophenol',
  'mercuric',
  'methyl bromide',
  'captafol',
  'ethylene dibromide',
  'dibromochloropropane',
  'chlordimeform',
];

function isBannedMedicine(name) {
  const lower = name.toLowerCase();
  return BANNED_ACTIVE_INGREDIENTS.some((term) => new RegExp(`\\b${term}\\b`).test(lower));
}

// A numeric amount with a dosage unit (for example "2 g per litre" or
// "500 ml/acre"). Repeat intervals like "after 7 days" are not matched.
const NUMERIC_DOSE_PATTERN = /\b\d+(?:\.\d+)?\s*(?:ml|millilit(?:re|er)s?|l|lit(?:re|er)s?|g|gm|grams?|kg|mg|teaspoons?|tablespoons?|pumps?|buckets?|acres?|hectares?|ha)\b/i;

// Models occasionally drift on key names (for example "security" instead of
// "safety" or "how_to_apply" instead of "howToUse"). Accept common variants
// and always store the canonical keys.
const MEDICINE_FIELD_ALIASES = {
  name: ['name', 'activeingredient', 'ingredient'],
  type: ['type', 'category', 'class', 'medicinetype'],
  purpose: ['purpose', 'whatitdoes', 'use', 'target'],
  howToUse: ['howtouse', 'howtoapply', 'usage', 'directions', 'application'],
  safety: ['safety', 'security', 'safetyprecautions', 'precautions', 'warning', 'warnings'],
};

function normalizeFieldKey(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickMedicineField(item, field) {
  if (!item || typeof item !== 'object') return '';
  const fields = new Map(
    Object.entries(item).map(([key, value]) => [normalizeFieldKey(key), value]),
  );
  for (const alias of MEDICINE_FIELD_ALIASES[field]) {
    const value = fields.get(alias);
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

// A numeric amount with a dosage unit is rejected in the Hindi block too, so
// the bilingual reply can never smuggle a dose past the English-side check.
const NUMERIC_DOSE_PATTERN_HI = /(?:\d+(?:\.\d+)?\s*(?:ml|millilit(?:re|er)s?|l|lit(?:re|er)s?|g|gm|grams?|kg|mg|teaspoons?|tablespoons?|pumps?|buckets?|acres?|hectares?|ha)\b|\d+(?:\.\d+)?\s*(?:मिली|लीटर|ग्राम|किलो|किग्रा|मि\.?ग्रा|चम्मच|एकड़|हेक्टेयर|पंप))/i;

// Strict validation of the Hindi companion block. Every array must mirror the
// English one item for item; one missing or malformed piece rejects the whole
// reply so the caller retries with the next provider or falls back to rules.
function parseHindiBlock(raw, { sectionsCount, actionsCount, medicinesCount }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = cleanText(raw.title, 140);
  const summary = cleanText(raw.summary, 900);
  if (title.length < 3 || summary.length < 20) return null;

  if (!Array.isArray(raw.sections) || raw.sections.length !== sectionsCount) return null;
  const sections = [];
  for (const section of raw.sections) {
    const heading = cleanText(section?.heading, 90);
    const body = cleanText(section?.body, 1300);
    if (heading.length < 2 || body.length < 15) return null;
    sections.push({ heading, body });
  }

  if (!Array.isArray(raw.actions) || raw.actions.length !== actionsCount) return null;
  const actions = [];
  for (const action of raw.actions) {
    const text = cleanText(action, 260);
    if (text.length < 5) return null;
    actions.push(text);
  }

  const hi = { title, summary, sections, actions };
  if (medicinesCount > 0) {
    if (!Array.isArray(raw.medicines) || raw.medicines.length !== medicinesCount) return null;
    const medicines = [];
    for (const item of raw.medicines) {
      const purpose = cleanText(pickMedicineField(item, 'purpose'), 280);
      const howToUse = cleanText(pickMedicineField(item, 'howToUse'), 520);
      const safety = cleanText(pickMedicineField(item, 'safety'), 300);
      if (purpose.length < 6 || howToUse.length < 10 || safety.length < 6) return null;
      if (
        NUMERIC_DOSE_PATTERN_HI.test(purpose)
        || NUMERIC_DOSE_PATTERN_HI.test(howToUse)
        || NUMERIC_DOSE_PATTERN_HI.test(safety)
      ) {
        return null;
      }
      medicines.push({ purpose, howToUse, safety });
    }
    hi.medicines = medicines;
  }
  return hi;
}

export function parseExplanation(raw, meta) {
  if (typeof raw !== 'string') return null;
  let text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  text = text.slice(first, last + 1);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const title = cleanText(data.title, 140);
  const summary = cleanText(data.summary, 900);
  if (title.length < 3 || summary.length < 20) return null;

  if (!Array.isArray(data.sections)) return null;
  const sections = data.sections
    .slice(0, 5)
    .map((section) => ({
      heading: cleanText(section?.heading, 90),
      body: cleanText(section?.body, 1300),
    }))
    .filter((section) => section.heading.length >= 2 && section.body.length >= 15);
  if (sections.length < 2) return null;

  if (!Array.isArray(data.actions)) return null;
  const actions = data.actions
    .map((action) => cleanText(action, 260))
    .filter((action) => action.length >= 5)
    .slice(0, 5);
  if (actions.length < 1) return null;

  // Optional crop-protection items generated for plant scans. Entries missing
  // required fields, naming a banned active ingredient or containing a fixed
  // numeric dose are dropped instead of failing the whole explanation.
  const medicines = Array.isArray(data.medicines)
    ? data.medicines
      .slice(0, 8)
      .map((item) => ({
        name: cleanText(pickMedicineField(item, 'name'), 90),
        type: normalizeMedicineType(pickMedicineField(item, 'type')),
        purpose: cleanText(pickMedicineField(item, 'purpose'), 280),
        howToUse: cleanText(pickMedicineField(item, 'howToUse'), 520),
        safety: cleanText(pickMedicineField(item, 'safety'), 300),
      }))
      .filter((item) => (
        item.name.length >= 3
        && item.type.length >= 2
        && item.purpose.length >= 8
        && item.howToUse.length >= 12
        && item.safety.length >= 8
        && !isBannedMedicine(item.name)
        && !NUMERIC_DOSE_PATTERN.test(item.howToUse)
      ))
      .slice(0, 3)
    : [];

  const hi = parseHindiBlock(data.translations?.hi, {
    sectionsCount: sections.length,
    actionsCount: actions.length,
    medicinesCount: medicines.length,
  });
  if (!hi) return null;

  return {
    title,
    summary,
    sections,
    actions,
    ...(medicines.length ? { medicines } : {}),
    translations: { hi },
    source: 'ai',
    provider: meta.provider,
    generatedAt: meta.generatedAt,
  };
}

// ---------------------------------------------------------------------------
// Deterministic fallback explanations (used when no AI key is set or the call fails)
// ---------------------------------------------------------------------------

function soilRules(context) {
  const { soilType, confidence, probabilities = [], knowledge } = context;
  const info = knowledge || SOIL_KNOWLEDGE[soilType] || {};
  const others = probabilities.slice(1, 4).map((p) => `${p.soilType} (${pct(p.probability)})`).join(', ');
  const confident = confidence >= 0.75;
  return {
    title: `${soilType}: what this means for your field`,
    summary: `The image model identifies this sample as ${soilType} with ${pct(confidence)} confidence. ${info.summary || ''} Use the notes below to plan crops and care for this soil.`.trim(),
    sections: [
      {
        heading: 'What this soil means',
        body: `${soilType}${info.alsoKnownAs ? `, also called ${info.alsoKnownAs},` : ''} ${info.summary || 'is the soil type predicted from your photo.'} Its main strengths are ${(info.strengths || []).join('; ').toLowerCase() || 'explained in the crop notes'}.`,
      },
      {
        heading: 'Crops that suit this soil',
        body: `The soil reference suggests ${(info.bestCrops || []).join(', ') || 'crops matched to local conditions'}. Match the final choice with your season, irrigation and the crop recommendation step, which uses your N, P, K, pH and weather readings.`,
      },
      {
        heading: 'Reading the Grad-CAM',
        body: `The Grad-CAM overlay colours the parts of the photo that most influenced the soil-type model; warmer colours had a stronger influence on the prediction. It explains the model's attention, not a laboratory property of the soil. The model is ${confident ? 'fairly confident' : 'only moderately confident'} in this result${others ? `; the next closest classes were ${others}` : ''}.`,
      },
      {
        heading: 'Care and caution',
        body: `${info.watchouts?.length ? `Watch-outs for this soil: ${info.watchouts.join('; ')}.` : 'Check local soil conditions before major inputs.'} This result is a decision aid; confirm important soil and input decisions with a local agriculture officer or a laboratory soil test.`,
      },
    ],
    actions: [
      'Continue to the crop recommendation step with your field readings.',
      'Confirm the soil type with a local agriculture officer before major input decisions.',
      'If the photo was taken in poor light, retake it in even daylight for a steadier result.',
    ],
  };
}

function cropRules(context) {
  const { topCrops = [], inputs = {}, soilType } = context;
  const top = topCrops[0];
  const second = topCrops[1];
  const gap = second ? top.probability - second.probability : 1;
  const cropList = topCrops
    .map((item, index) => `${index + 1}. ${item.label} (${pct(item.probability)}): ${item.note || cropNote(item.crop) || 'suited to the given field conditions'}`)
    .join('\n');
  const inputText = `N ${inputs.nitrogen} kg/ha, P ${inputs.phosphorus} kg/ha, K ${inputs.potassium} kg/ha, pH ${inputs.ph}, ${inputs.temperature}°C, ${inputs.humidity}% humidity and ${inputs.rainfall} mm rainfall`;
  return {
    title: `Top crop choices for your ${soilType || 'soil'}`,
    summary: `The model ranks ${top.label} first with a ${pct(top.probability)} score, followed by ${topCrops.slice(1).map((item) => `${item.label} (${pct(item.probability)})`).join(', ')}. These are model scores from your soil readings and weather inputs, not guaranteed yields.`,
    sections: [
      {
        heading: 'Why the top crop leads',
        body: `${top.label} matches your recorded conditions of ${inputText}${soilType ? ` on ${soilType}` : ''}. ${top.note || cropNote(top.crop)} ${gap < 0.1 && second ? `The lead over ${second.label} is narrow (${pct(gap)}), so treat the top two as close options worth comparing locally.` : `It leads the second choice, ${second?.label || 'the next crop'}, by ${pct(gap)}.`}`,
      },
      {
        heading: 'The five options',
        body: cropList,
      },
      {
        heading: 'How to read these scores',
        body: `Each percentage is the model's relative preference among crops that fit your readings. A score is not a yield forecast and does not include market prices, labour or water availability, so weigh those before planting.`,
      },
      {
        heading: 'Before you sow',
        body: `Choose a locally released variety for your season and confirm seed treatment and sowing window with your nearest Krishi Vigyan Kendra or agriculture officer. Next, run the fertilizer and deficiency check to plan nutrition for the chosen crop.`,
      },
    ],
    actions: [
      `Compare ${top.label}${second ? ` and ${second.label}` : ''} with local yield and market advice.`,
      'Continue to the fertilizer and deficiency check for this test.',
      'Confirm the final crop choice with local extension staff before sowing.',
    ],
  };
}

function fertilizerRules(context) {
  const { topFertilizers = [], topFeatures = [], health, soilType, recommendedCrop } = context;
  const top = topFertilizers[0];
  const second = topFertilizers[1];
  const gap = second ? top.probability - second.probability : 1;
  const deficiencies = health.deficiencies || [];
  const deficiencyText = deficiencies.length
    ? deficiencies.map((item) => `${item.label} is ${item.status.toLowerCase()} (${item.advice})`).join(' ')
    : 'No major deficiencies were flagged for nitrogen, phosphorus, potassium, organic carbon, pH, moisture or salinity.';
  const healthy = Object.values(health.parameters)
    .filter((param) => param.score === 100)
    .map((param) => param.label);
  const featureText = topFeatures
    .slice(0, 5)
    .map((feature) => `${feature.feature} (${feature.shapValue > 0 ? 'pushing toward' : 'pushing away'}, ${feature.shapValue.toFixed(3)})`)
    .join(', ');
  return {
    title: `${health.status} soil health: ${top.fertilizer} recommended`,
    summary: `The soil health score is ${health.score}/100 (${health.status}). ${top.fertilizer} is the top fertilizer match at ${pct(top.probability)} confidence${deficiencies.length ? `, with ${deficiencies.length} parameter${deficiencies.length === 1 ? '' : 's'} needing attention` : ', with no major deficiencies flagged'}.`,
    sections: [
      {
        heading: 'Deficiency check',
        body: `Out of seven parameters, ${healthy.length} scored full marks${healthy.length ? ` (${healthy.join(', ')})` : ''}. ${deficiencyText}`,
      },
      {
        heading: `Why ${top.fertilizer}`,
        body: `${fertilizerNote(top.fertilizer)} With ${top.fertilizer} at ${pct(top.probability)}${second ? ` and ${second.fertilizer} at ${pct(second.probability)}` : ''}, ${gap < 0.1 && second ? `the top two are close (${pct(gap)} apart), so compare availability and cost locally.` : 'the model shows a clear preference.'} ${recommendedCrop ? `This plan is aligned with your recommended crop, ${recommendedCrop}.` : ''}`,
      },
      {
        heading: 'What drove the model',
        body: `SHAP values show how each input moved the fertilizer prediction for this field${soilType ? ` on ${soilType}` : ''}. The strongest drivers were ${featureText || 'led by the soil nutrients in your readings'}. Positive values push toward ${top.fertilizer}; negative values pull away from it. Inputs such as organic carbon, moisture and soil pH often matter as much as direct nutrient levels.`,
      },
      {
        heading: 'Using it safely',
        body: 'Confirm the exact quantity, grade and timing with a local agriculture officer or your soil test report; do not simply increase the dose. Split nitrogen applications where advised, incorporate organic matter such as well-rotted compost or FYM, and avoid over-application that can waste money or harm soil health. Retest after the season to track change.',
      },
    ],
    actions: [
      `Review ${top.fertilizer} with a local dealer or agriculture officer before buying.`,
      'Download the PDF report and keep it with your field records.',
      'Retest soil after harvest and compare the health score.',
    ],
  };
}

function deg(value) {
  return value === null || value === undefined ? null : `${Math.round(Number(value))}°C`;
}

function kmh(value) {
  return value === null || value === undefined ? null : `${Math.round(Number(value))} km/h`;
}

function clockLabel(local) {
  if (!local) return null;
  const hour = ((local.hours % 24) + 24) % 24;
  const suffix = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12} ${suffix}`;
}

function weatherRules(context) {
  const current = context.current || {};
  const today = context.today || null;
  const next24 = context.next24h || {};
  const outlook = context.rainOutlook || null;
  const history = context.history24h || null;
  const advisories = Array.isArray(context.advisories) ? context.advisories : [];
  const alerts = Array.isArray(context.officialAlerts) ? context.officialAlerts : [];
  const nextDays = Array.isArray(context.nextDays) ? context.nextDays : [];
  const place = context.location || 'your farm';

  const nowParts = [];
  if (current.condition) nowParts.push(current.condition.toLowerCase());
  if (deg(current.temperatureC)) nowParts.push(`${deg(current.temperatureC)}${deg(current.feelsLikeC) && deg(current.feelsLikeC) !== deg(current.temperatureC) ? ` (feels like ${deg(current.feelsLikeC)})` : ''}`);
  if (current.humidity !== null && current.humidity !== undefined) nowParts.push(`${Math.round(current.humidity)}% humidity`);
  if (kmh(current.windKmh)) nowParts.push(`wind ${kmh(current.windKmh)}${current.windDirection ? ` from the ${current.windDirection.toLowerCase()}` : ''}`);
  if (current.rainChancePercent !== null && current.rainChancePercent !== undefined) nowParts.push(`${Math.round(current.rainChancePercent)}% rain chance`);
  const nowText = nowParts.length
    ? `Right now at ${place} it is ${nowParts.join(', ')}.`
    : `Weather readings for ${place} are limited right now.`;

  const todayText = today
    ? `Today's high is ${deg(today.maxC) || 'not available'} and the low is ${deg(today.minC) || 'not available'}${today.condition ? `, mainly ${today.condition.toLowerCase()}` : ''}${today.rainChancePercent !== null && today.rainChancePercent !== undefined ? `, with a ${Math.round(today.rainChancePercent)}% rain chance` : ''}.`
    : '';
  let rainText = '';
  if (outlook && outlook.maxProbability !== null && outlook.maxProbability !== undefined) {
    if (outlook.firstRain) {
      const first = outlook.firstRain;
      const when = clockLabel(first.local);
      rainText = `Rain may begin ${when ? `around ${when}` : 'in the next 24 hours'} (${Math.round(first.probabilityPercent)}% chance)${outlook.totalMm > 0 ? `, with about ${outlook.totalMm} mm expected over the next 24 hours` : ''}.`;
    } else if (outlook.maxProbability >= 25) {
      rainText = `Rain chance reaches ${Math.round(outlook.maxProbability)}% over the next 24 hours${outlook.totalMm > 0 ? `, with about ${outlook.totalMm} mm possible` : ''}.`;
    } else {
      rainText = `No meaningful rain is expected over the next 24 hours (peak chance ${Math.round(outlook.maxProbability)}%).`;
    }
  }
  const trendText = next24.maxTempC !== null && next24.maxTempC !== undefined && next24.minTempC !== null && next24.minTempC !== undefined
    ? `Temperatures over the next 24 hours range from about ${deg(next24.minTempC)} to ${deg(next24.maxTempC)}${kmh(next24.maxGustKmh) ? `, with gusts up to ${kmh(next24.maxGustKmh)}` : ''}.`
    : '';

  const advisoryLines = advisories.slice(0, 4).map((item) => `${item.title}${item.window ? ` (${item.window})` : ''}: ${item.action}`);
  const actionLines = advisories.slice(0, 3).map((item) => item.action);
  const alertText = alerts.length
    ? `Official alerts: ${alerts.map((alert) => `${alert.title}${alert.area ? ` for ${alert.area}` : ''}`).join('; ')}. Follow local authority instructions.`
    : '';

  const dayLines = nextDays.slice(0, 3).map((day) => (
    `${day.date || 'Upcoming day'}: ${day.condition || 'conditions available'}${deg(day.maxC) ? `, high ${deg(day.maxC)}` : ''}${deg(day.minC) ? ` / low ${deg(day.minC)}` : ''}${day.rainChancePercent !== null && day.rainChancePercent !== undefined ? `, ${Math.round(day.rainChancePercent)}% rain chance` : ''}`
  )).join('. ');
  const historyText = history && history.totalRainMm !== null && history.totalRainMm !== undefined
    ? `In the last 24 hours the temperature stayed between ${deg(history.minTempC) || 'n/a'} and ${deg(history.maxTempC) || 'n/a'}, with ${history.totalRainMm} mm of rain${history.maxGustKmh ? ` and peak gusts of ${kmh(history.maxGustKmh)}` : ''}.`
    : '';

  return {
    title: `Weather field note for ${place}`,
    summary: `${nowText} ${todayText} ${rainText}`.replace(/\s+/g, ' ').trim(),
    sections: [
      {
        heading: 'Weather right now',
        body: nowText,
      },
      {
        heading: 'Next 24 hours and rain',
        body: [todayText, rainText, trendText].filter(Boolean).join(' ') || 'Hourly forecast details are not available right now.',
      },
      {
        heading: 'What to do in the field',
        body: advisoryLines.length
          ? `${advisoryLines.join(' ')}${alertText ? ` ${alertText}` : ''}`
          : 'No strong weather stress is flagged for the next 24 hours. Keep to your normal field schedule and check again before spraying or irrigating.',
      },
      {
        heading: 'Looking ahead',
        body: [
          dayLines ? `Coming days — ${dayLines}.` : '',
          historyText,
          alertText && !advisoryLines.length ? alertText : '',
          'This note is a decision aid based on the weather data shown on this page. Follow official warnings and check actual field conditions before acting.',
        ].filter(Boolean).join(' '),
      },
    ],
    actions: [
      ...(actionLines.length ? actionLines : ['Check the Weather page again before spraying or irrigating.']),
      alertText ? 'Follow instructions from local authorities and weather warnings.' : 'Confirm major field decisions with your local agriculture officer.',
      'Recheck the forecast before starting field work or irrigation.',
    ].slice(0, 4),
  };
}

function plantDiseaseRules(context) {
  const { crop, condition, healthy, confidence = 0, predictions = [], guide = {} } = context;
  const second = predictions[1];
  const confident = Number(confidence) >= 0.75;
  const runnerUp = second
    ? `${second.crop} ${second.healthy ? 'healthy leaf' : second.condition} (${pct(second.probability)})`
    : 'the next class';
  const confidenceText = confident
    ? 'The model is fairly confident in this top match'
    : `The model is only moderately confident${second ? `; the closest alternative is ${runnerUp}, so compare the visible symptoms carefully` : ''}`;
  const symptoms = Array.isArray(guide.symptoms) ? guide.symptoms : [];
  const management = Array.isArray(guide.management) ? guide.management : [];
  const label = healthy ? `${crop} · Healthy` : `${crop} · ${condition}`;
  const title = healthy
    ? `${crop} leaf looks healthy`
    : `${condition} on ${crop}: what to check and do next`;
  const summary = (healthy
    ? `The leaf photo model reads this ${crop} leaf as healthy with ${pct(confidence)} confidence. ${guide.summary || ''} Keep scouting to catch early problems.`
    : `The leaf photo model identifies ${condition} on ${crop} with ${pct(confidence)} confidence. ${guide.summary || ''} Use the guide below and confirm any treatment locally.`
  ).replace(/\s+/g, ' ').trim();
  const riskText = healthy
    ? 'No loss is expected from this leaf if the crop stays healthy, but early spots or pests are easy to miss and are cheaper to manage when caught early.'
    : `If ignored, ${guide.conditionType === 'Insect pest' ? 'this pest' : 'this disease'} can spread to more leaves and reduce the plant's healthy leaf area, which weakens growth and can lower yield and quality.`;
  const remedyText = management.slice(0, 3).join(' ') || 'Keep scouting the crop and remove badly affected leaves or plants where practical.';
  // The built-in fallback deliberately does not name a medicine or dose; the
  // live AI guide does that, and the farmer confirms it locally.
  const medicineText = healthy
    ? 'No medicine is needed for a healthy leaf. Keep scouting weekly, maintain balanced nutrition and spacing, and avoid excess nitrogen that pushes soft growth.'
    : `A specific medicine cannot be named from this offline guide. Ask a local agriculture officer or Krishi Vigyan Kendra for a product labelled for ${condition.toLowerCase()} on ${crop.toLowerCase()}. Use only the dose printed on the label, spray in the cool part of the day with full leaf coverage, follow the repeat interval and waiting period, and rotate active ingredients so resistance does not build. Wear full sleeves, gloves and a mask, and keep children and animals away while spraying.`;
  const actions = management.slice(0, 2).map((step) => step.replace(/\.$/, ''));
  actions.push('Confirm any chemical treatment, product and dose with a local agriculture officer.');
  if (!healthy) actions.push('Scan another leaf if spots or damage are spreading.');

  return {
    title,
    summary,
    sections: [
      {
        heading: 'What the leaf shows',
        body: `${label} is the top match (${pct(confidence)}). ${confidenceText}. ${symptoms.length ? `Symptoms to look for: ${symptoms.join('; ').toLowerCase()}.` : ''}${guide.summary ? ` ${guide.summary}` : ''} ${riskText}`.replace(/\s+/g, ' ').trim(),
      },
      {
        heading: 'How it spreads',
        body: guide.spread || (healthy
          ? 'A healthy leaf is not a source of infection, but nearby plants can still carry early symptoms that are easy to miss.'
          : 'Ask a local agriculture officer how this problem spreads in your area and season.'),
      },
      {
        heading: 'Immediate remedies',
        body: `Start with low-cost cultural and physical steps. ${remedyText}`,
      },
      {
        heading: 'Medicine and how to use it',
        body: medicineText,
      },
      {
        heading: 'Before you act',
        body: `This note comes from a single leaf photo, so it is a decision aid rather than a confirmed diagnosis. ${confident ? 'Confidence is high, but other conditions can still look similar.' : 'Because confidence is moderate, check the leaf against the symptoms above and compare the runner-up matches.'} Confirm major treatment decisions with your local agriculture officer or Krishi Vigyan Kendra.`,
      },
    ],
    actions: actions.slice(0, 4),
  };
}

export function buildRulesExplanation(stage, context, meta = {}) {
  let content;
  if (stage === 'soil') content = soilRules(context);
  else if (stage === 'crop') content = cropRules(context);
  else if (stage === 'fertilizer') content = fertilizerRules(context);
  else if (stage === 'weather') content = weatherRules(context);
  else if (stage === 'plant_disease') content = plantDiseaseRules(context);
  else throw new Error(`Unknown explanation stage: ${stage}`);

  return {
    ...content,
    translations: { hi: buildHindiRules(stage, context) },
    source: 'rules',
    provider: meta.provider || 'CropVeda AI agronomy rules',
    generatedAt: meta.generatedAt || new Date().toISOString(),
    ...(meta.fallbackReason ? { fallbackReason: meta.fallbackReason } : {}),
  };
}

// Appended on the single retry after the provider returns JSON that does not
// match the schema (some models merge two section objects into one).
const RETRY_INSTRUCTION = `IMPORTANT: Your previous reply could not be used because it was not a valid JSON object matching the required schema.
Reply again with ONLY the JSON object. Every section must be its own separate object inside the "sections" array, each with exactly one "heading" key and one "body" key. Never merge two sections into one object. Include the complete "translations" object with a "hi" block: the same number and order of sections and actions as the English fields (and for a leaf guide, one Hindi medicine item with purpose, howToUse and safety for every English medicine item). Do not leave any required field empty.`;

function fallbackReasonFor(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'timeout';
  return error?.fallbackReason || 'provider_error';
}

export function createAiService({ config, logger, fetchImpl = globalThis.fetch }) {
  const providers = getAiProviders(config.ai);
  const primary = providers[0] || null;

  async function callProvider(provider, prompt, stage, timeoutMs) {
    const request = requestForProvider(provider, prompt, stage);
    if (!request) throw Object.assign(new Error('No AI provider configured'), { fallbackReason: 'not_configured' });

    const doFetch = (body) => fetchImpl(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    let response = await doFetch(request.body);
    if (!response.ok && (response.status === 400 || response.status === 422) && request.body.response_format) {
      // Some OpenAI-compatible servers do not support response_format; retry once without it.
      const { response_format: _ignored, ...fallbackBody } = request.body;
      response = await doFetch(fallbackBody);
    }
    if (!response.ok) {
      const error = new Error(`AI provider returned HTTP ${response.status}`);
      error.fallbackReason = 'provider_error';
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    return {
      content: extractContent(data),
      finishReason: data?.choices?.[0]?.finish_reason ?? null,
    };
  }

  async function tryProvider(provider, stage, prompt, generatedAt) {
    const deadline = Date.now() + config.ai.timeoutMs;
    let raw;
    let finishReason = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remaining = deadline - Date.now();
      if (attempt > 0 && remaining < 1000) break;
      const attemptPrompt = attempt === 0 ? prompt : `${prompt}\n\n${RETRY_INSTRUCTION}`;
      const result = await callProvider(provider, attemptPrompt, stage, Math.max(remaining, 1000));
      raw = result.content;
      finishReason = result.finishReason;
      const parsed = parseExplanation(raw, { provider: provider.model, generatedAt });
      if (parsed) return { parsed };
    }
    return { parsed: null, finishReason, contentLength: typeof raw === 'string' ? raw.length : 0 };
  }

  return {
    provider: primary?.id || 'rules',
    model: primary?.model || 'rules',
    providers: providers.map((provider) => provider.id),
    async generate(stage, context) {
      const generatedAt = new Date().toISOString();
      if (!providers.length) {
        return buildRulesExplanation(stage, context, { generatedAt, fallbackReason: 'not_configured' });
      }
      const prompt = buildPrompt(stage, context);
      let lastReason = 'provider_error';

      for (const provider of providers) {
        try {
          const result = await tryProvider(provider, stage, prompt, generatedAt);
          if (result.parsed) return result.parsed;
          lastReason = 'invalid_response';
          logger?.warn(
            {
              stage,
              provider: provider.id,
              model: provider.model,
              fallbackReason: 'invalid_response',
              finishReason: result.finishReason,
              contentLength: result.contentLength,
            },
            'AI provider returned invalid JSON after a retry; trying next provider',
          );
        } catch (error) {
          lastReason = fallbackReasonFor(error);
          logger?.warn(
            {
              stage,
              provider: provider.id,
              model: provider.model,
              fallbackReason: lastReason,
              status: error?.status,
              err: error?.message,
            },
            'AI provider failed; trying next provider',
          );
        }
      }

      logger?.warn(
        { stage, fallbackReason: lastReason, providersTried: providers.map((provider) => provider.id) },
        'all AI providers failed; using rules fallback',
      );
      return buildRulesExplanation(stage, context, { generatedAt, fallbackReason: lastReason });
    },
  };
}
