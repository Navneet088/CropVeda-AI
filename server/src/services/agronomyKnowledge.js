// Compact, conservative agronomy notes. They ground both the LLM prompts and
// the rules fallback so explanations never depend on the LLM being available.

export const SOIL_KNOWLEDGE = {
  'Black Soil': {
    alsoKnownAs: 'Regur or black cotton soil',
    summary: 'Clay-rich, moisture-retentive soil formed from weathered basalt, widely found in the Deccan plateau.',
    strengths: ['High moisture holding capacity', 'Rich in calcium, magnesium and potash', 'Self-mulching cracks help aeration when dry'],
    watchouts: ['Can become sticky and waterlogged', 'Often low in nitrogen, phosphorus and organic matter', 'Needs careful tillage timing'],
    bestCrops: ['Cotton', 'Soybean', 'Chickpea', 'Sorghum', 'Wheat'],
  },
  'Cinder Soil': {
    alsoKnownAs: 'Volcanic cinder soil',
    summary: 'Coarse, porous soil formed from volcanic cinders and ash, with rapid drainage and low water retention.',
    strengths: ['Excellent drainage and aeration', 'Warms quickly in the morning', 'Good root-zone oxygen for suitable crops'],
    watchouts: ['Dries out quickly and leaches nutrients', 'Low natural fertility and organic matter', 'Needs frequent irrigation and organic inputs'],
    bestCrops: ['Vegetables', 'Tubers', 'Orchard fruits', 'Plantation crops with irrigation'],
  },
  'Laterite Soil': {
    alsoKnownAs: 'Lateritic soil',
    summary: 'Weathered, iron-rich soil typical of warm, humid regions with heavy seasonal rainfall.',
    strengths: ['Good drainage', 'Workable when moist', 'Suited to plantation and horticulture crops with management'],
    watchouts: ['Acidic and low in nitrogen, phosphorus and potassium', 'Hardens on exposure and is erosion-prone', 'Needs lime and organic matter'],
    bestCrops: ['Tea', 'Coffee', 'Cashew', 'Rubber', 'Pineapple', 'Tapioca'],
  },
  'Peat Soil': {
    alsoKnownAs: 'Organic or peaty soil',
    summary: 'Wet soil with a high share of partly decomposed organic matter, usually acidic and moisture-rich.',
    strengths: ['Very high organic matter and moisture holding', 'Good structure once drained', 'Supports horticulture with management'],
    watchouts: ['Needs drainage and acidity correction', 'Can subside if over-drained', 'Nutrient availability can be uneven'],
    bestCrops: ['Paddy', 'Vegetables', 'Horticultural crops after drainage and liming'],
  },
  'Yellow Soil': {
    alsoKnownAs: 'Yellow-brown soil',
    summary: 'Yellowish soil with hydrated iron oxides, usually sandy loam to clay with moderate fertility.',
    strengths: ['Generally workable and well to moderately drained', 'Responds well to organic matter', 'Suited to a range of field crops'],
    watchouts: ['Prone to nutrient leaching and slope erosion', 'Often slightly acidic', 'Needs balanced fertilizer and organic additions'],
    bestCrops: ['Rice', 'Maize', 'Millets', 'Groundnut', 'Pulses', 'Vegetables'],
  },
};

export const CROP_KNOWLEDGE = {
  rice: 'Rice is a staple cereal that performs best in warm, humid conditions with assured water and pH near 6.0–7.0.',
  maize: 'Maize is a versatile cereal for warm seasons with moderate rainfall and good nitrogen supply.',
  chickpea: 'Chickpea is a rabi pulse that fixes nitrogen and does well in receding-moisture soils.',
  kidneybeans: 'Kidney beans are a short-duration pulse for cool, well-drained seasons with moderate fertility.',
  pigeonpeas: 'Pigeon peas are a hardy kharif pulse, tolerant of dry spells and useful for soil nitrogen.',
  mothbeans: 'Moth beans are a drought-hardy pulse suited to light soils and low rainfall areas.',
  mungbean: 'Mung bean is a short-duration pulse that fits between main crops and improves soil nitrogen.',
  blackgram: 'Black gram is a warm-season pulse that grows well in loamy soils with good drainage.',
  lentil: 'Lentil is a cool-season pulse suited to rabi planting on moisture-retentive loams.',
  pomegranate: 'Pomegranate is a hardy fruit crop for semi-arid regions with good drainage and sun.',
  banana: 'Banana is a high-water, high-nutrient fruit crop that needs fertile soil and steady irrigation.',
  mango: 'Mango is a perennial fruit crop for frost-free tropical climates with well-drained soil.',
  grapes: 'Grapes need a dry, sunny ripening period and careful canopy and water management.',
  watermelon: 'Watermelon is a warm-season fruit needing sandy loams, sunshine and steady early moisture.',
  muskmelon: 'Muskmelon is a warm-season fruit for well-drained soils with moderate humidity.',
  apple: 'Apple is a temperate fruit crop requiring chill hours and well-drained, fertile soil.',
  orange: 'Orange is a subtropical citrus crop that prefers well-drained soil and regular irrigation.',
  papaya: 'Papaya is a fast-growing fruit crop for warm climates with well-drained, organic-rich soil.',
  coconut: 'Coconut is a coastal perennial that thrives in sandy, well-drained soils with high humidity.',
  cotton: 'Cotton is a warm-season fibre crop that performs well in deep, moisture-retentive black soils.',
  jute: 'Jute is a warm, humid-season fibre crop that responds to fertile, moisture-retentive loams.',
  coffee: 'Coffee is a shade-loving plantation crop for humid, well-drained, organic-rich soils.',
};

export const FERTILIZER_KNOWLEDGE = {
  Urea: 'Urea is a concentrated nitrogen source that supports leafy growth and greening. Split applications and incorporation reduce losses.',
  DAP: 'DAP supplies both nitrogen and phosphorus, mainly used as a basal starter to support early root development.',
  MOP: 'Muriate of Potash (MOP) supplies potassium, which supports grain filling, water balance and stress tolerance.',
  NPK: 'NPK is a balanced complex fertilizer supplying nitrogen, phosphorus and potassium together; the exact grade should match local recommendations.',
  SSP: 'Single Super Phosphate supplies phosphorus along with calcium and sulphur, usually placed near the root zone at sowing.',
  Compost: 'Compost adds organic matter and slowly released nutrients, improving soil structure, water holding and microbial activity.',
  'Zinc Sulphate': 'Zinc Sulphate corrects zinc deficiency, which can limit growth and yield in cereals and other crops.',
};

export const DEFICIENCY_MEANING = {
  nitrogen: 'Nitrogen drives leafy growth and protein formation; a low value usually means pale leaves and slow early growth.',
  phosphorus: 'Phosphorus supports root development, flowering and energy transfer; low levels can stunt roots and delay maturity.',
  potassium: 'Potassium regulates water balance, grain filling and stress tolerance; low levels can weaken stems and reduce grain quality.',
  organicCarbon: 'Organic carbon reflects soil organic matter, which feeds soil life and improves water and nutrient holding.',
  ph: 'Soil pH controls how readily nutrients dissolve; values outside the neutral range can lock up phosphorus and micronutrients.',
  moisture: 'Available soil moisture affects germination, nutrient uptake and stress; very low or very high moisture limits root function.',
  electricalConductivity: 'Electrical conductivity estimates soluble salts; a high reading can cause salinity stress and poor germination.',
};

export function soilNote(soilType) {
  return SOIL_KNOWLEDGE[soilType] || null;
}

export function cropNote(crop) {
  return CROP_KNOWLEDGE[String(crop).toLowerCase()] || '';
}

export function fertilizerNote(fertilizer) {
  return FERTILIZER_KNOWLEDGE[fertilizer] || '';
}
