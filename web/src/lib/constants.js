// Mirrors server/src/services/options.js. Keep both in sync with the encoders.
// Model values (crop keys, soil classes, categorical options) stay in English
// because they are sent to the server; labels shown in the interface go
// through t() so the Hindi dictionary can supply the local name.
import { t } from '../i18n/index.jsx';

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

export const SUPPORTED_LANGUAGES = [
  { code: 'en-IN', label: 'English' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'bn-IN', label: 'বাংলা (Bengali)' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'ml-IN', label: 'മലയാളം (Malayalam)' },
  { code: 'mr-IN', label: 'मराठी (Marathi)' },
  { code: 'gu-IN', label: 'ગુજરાતી (Gujarati)' },
  { code: 'pa-IN', label: 'ਪੰਜਾਬੀ (Punjabi)' },
  { code: 'od-IN', label: 'ଓଡ଼ିଆ (Odia)' },
];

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

export const FERTILIZER_CLASSES = ['Compost', 'DAP', 'MOP', 'NPK', 'SSP', 'Urea', 'Zinc Sulphate'];

export function cropLabel(key) {
  if (!key) return '';
  const base = CROP_LABELS[key] || String(key).replace(/(^|\s)\w/g, (char) => char.toUpperCase());
  return t(base);
}

export function languageLabel(code) {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code)?.label || code || 'English';
}

// Best-fit texture category for the fertilizer model, based on the photo result.
export const SOIL_TO_TEXTURE = {
  'Black Soil': 'Clay',
  'Cinder Soil': 'Sandy',
};

// The fertilizer model only knows seven field crops. Map when the recommended
// crop is one of them; otherwise the farmer picks the closest crop themselves.
export function cropTypeForModel(cropKey) {
  if (!cropKey) return '';
  const label = CROP_LABELS[cropKey] || cropKey;
  return CATEGORICAL_OPTIONS.cropType.find((option) => option.toLowerCase() === String(label).toLowerCase()) || '';
}

export const DEFAULT_CONFIG = {
  artifactTtlMinutes: 30,
  maxUploadBytes: 5 * 1024 * 1024,
  weatherEnabled: false,
  mandiEnabled: false,
};

// Keys match the server's canonical input names. The SHAP service returns
// display names from the Python feature list ("Crop Growth Stage", "Soil
// Moisture", …), so those are mapped to the same translated labels too.
export const FEATURE_LABELS = {
  'Soil Type': 'Soil type',
  'Soil pH': 'Soil pH',
  'Soil Moisture': 'Moisture',
  'Organic Carbon': 'Organic carbon',
  'Electrical Conductivity': 'Electrical conductivity',
  'Nitrogen Level': 'Nitrogen',
  'Phosphorus Level': 'Phosphorus',
  'Potassium Level': 'Potassium',
  Temperature: 'Temperature',
  Humidity: 'Humidity',
  Rainfall: 'Rainfall',
  'Crop Type': 'Crop type',
  'Crop Growth Stage': 'Growth stage',
  Season: 'Season',
  'Irrigation Type': 'Irrigation type',
  'Previous Crop': 'Previous crop',
  Region: 'Region',
  'Fertilizer Used Last Season': 'Fertilizer used last season',
  'Yield Last Season': 'Yield last season',
  soilType: 'Soil type',
  soilPh: 'Soil pH',
  moisture: 'Moisture',
  organicCarbon: 'Organic carbon',
  electricalConductivity: 'Electrical conductivity',
  nitrogen: 'Nitrogen',
  phosphorus: 'Phosphorus',
  potassium: 'Potassium',
  temperature: 'Temperature',
  humidity: 'Humidity',
  rainfall: 'Rainfall',
  cropType: 'Crop type',
  growthStage: 'Growth stage',
  season: 'Season',
  irrigationType: 'Irrigation type',
  previousCrop: 'Previous crop',
  region: 'Region',
  fertilizerUsedLastSeason: 'Fertilizer used last season',
  yieldLastSeason: 'Yield last season',
};

export function featureLabel(key) {
  const base = FEATURE_LABELS[key] || String(key).replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  return t(base);
}
