// Categorical vocabularies must match the fitted OrdinalEncoder in
// models/ordinal_encoder.pkl (verified 2026-12-29). If encoders are retrained,
// update these lists (and the mirror in docs/API.md).

export const SOIL_CLASSES = ['Black Soil', 'Cinder Soil', 'Laterite Soil', 'Peat Soil', 'Yellow Soil'];

export const CATEGORICAL_OPTIONS = {
  soilType: ['Clay', 'Loamy', 'Sandy', 'Silt'],
  cropType: ['Cotton', 'Maize', 'Potato', 'Rice', 'Sugarcane', 'Tomato', 'Wheat'],
  growthStage: ['Flowering', 'Harvest', 'Sowing', 'Vegetative'],
  season: ['Kharif', 'Rabi', 'Zaid'],
  irrigationType: ['Canal', 'Drip', 'Rainfed', 'Sprinkler'],
  previousCrop: ['Cotton', 'Maize', 'Potato', 'Rice', 'Sugarcane', 'Tomato', 'Wheat'],
  region: ['Central', 'East', 'North', 'South', 'West'],
};

export const FERTILIZER_CLASSES = ['Compost', 'DAP', 'MOP', 'NPK', 'SSP', 'Urea', 'Zinc Sulphate'];

export const CROP_LABELS = {
  apple: 'Apple',
  banana: 'Banana',
  blackgram: 'Black Gram',
  chickpea: 'Chickpea',
  coconut: 'Coconut',
  coffee: 'Coffee',
  cotton: 'Cotton',
  grapes: 'Grapes',
  jute: 'Jute',
  kidneybeans: 'Kidney Beans',
  lentil: 'Lentil',
  maize: 'Maize',
  mango: 'Mango',
  mothbeans: 'Moth Beans',
  mungbean: 'Mung Bean',
  muskmelon: 'Muskmelon',
  orange: 'Orange',
  papaya: 'Papaya',
  pigeonpeas: 'Pigeon Peas',
  pomegranate: 'Pomegranate',
  rice: 'Rice',
  watermelon: 'Watermelon',
};

export function cropLabel(key) {
  return CROP_LABELS[key] || String(key).replace(/(^|\s)\w/g, (char) => char.toUpperCase());
}

// Order of the 19 features expected by the XGBoost fertilizer model.
export const FERTILIZER_FEATURE_KEYS = [
  'soilType',
  'soilPh',
  'moisture',
  'organicCarbon',
  'electricalConductivity',
  'nitrogen',
  'phosphorus',
  'potassium',
  'temperature',
  'humidity',
  'rainfall',
  'cropType',
  'growthStage',
  'season',
  'irrigationType',
  'previousCrop',
  'region',
  'fertilizerUsedLastSeason',
  'yieldLastSeason',
];

export const FERTILIZER_CATEGORICAL_KEYS = FERTILIZER_FEATURE_KEYS.filter((key) => [
  'soilType', 'cropType', 'growthStage', 'season', 'irrigationType', 'previousCrop', 'region',
].includes(key));

export function fertilizerFeatureVector(input) {
  return FERTILIZER_FEATURE_KEYS.map((key) => input[key]);
}
