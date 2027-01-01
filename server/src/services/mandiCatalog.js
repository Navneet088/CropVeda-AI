// Mandi Bhav catalog: a curated basket of major Indian anaaj (cereals, pulses,
// oilseeds) mapped to the commodity names in the data.gov.in daily mandi feed
// (Agmarknet, Ministry of Agriculture and Farmers Welfare). Images are
// self-hosted under web/public/grains.

export const MANDI_CATEGORIES = Object.freeze([
  { id: 'cereals', label: 'Cereals & millets', localLabel: 'Anaaj' },
  { id: 'pulses', label: 'Pulses', localLabel: 'Dals' },
  { id: 'oilseeds', label: 'Oilseeds', localLabel: 'Telhan' },
]);

// State / UT ids used by the API (0 = all India). The data.gov.in feed lists
// states by name, so matchMandiStateIds maps those names (and known spellings)
// onto these ids.
export const MANDI_STATES = Object.freeze([
  { id: 0, name: 'All India' },
  { id: 1, name: 'Jammu & Kashmir' },
  { id: 2, name: 'Himachal Pradesh' },
  { id: 3, name: 'Punjab' },
  { id: 4, name: 'Chandigarh' },
  { id: 5, name: 'Uttarakhand' },
  { id: 6, name: 'Haryana' },
  { id: 7, name: 'NCT of Delhi' },
  { id: 8, name: 'Rajasthan' },
  { id: 9, name: 'Uttar Pradesh' },
  { id: 10, name: 'Bihar' },
  { id: 11, name: 'Sikkim' },
  { id: 12, name: 'Arunachal Pradesh' },
  { id: 13, name: 'Nagaland' },
  { id: 14, name: 'Manipur' },
  { id: 15, name: 'Mizoram' },
  { id: 16, name: 'Tripura' },
  { id: 17, name: 'Meghalaya' },
  { id: 18, name: 'Assam' },
  { id: 19, name: 'West Bengal' },
  { id: 20, name: 'Jharkhand' },
  { id: 21, name: 'Odisha' },
  { id: 22, name: 'Chhattisgarh' },
  { id: 23, name: 'Madhya Pradesh' },
  { id: 24, name: 'Gujarat' },
  { id: 25, name: 'Daman & Diu' },
  { id: 26, name: 'Dadra & Nagar Haveli' },
  { id: 27, name: 'Maharashtra' },
  { id: 28, name: 'Andhra Pradesh' },
  { id: 29, name: 'Karnataka' },
  { id: 30, name: 'Goa' },
  { id: 31, name: 'Lakshadweep' },
  { id: 32, name: 'Kerala' },
  { id: 33, name: 'Tamil Nadu' },
  { id: 34, name: 'Puducherry' },
  { id: 35, name: 'Andaman & Nicobar Islands' },
  { id: 36, name: 'Telangana' },
]);

const CC = {
  bySa30: 'https://creativecommons.org/licenses/by-sa/3.0/',
  bySa40: 'https://creativecommons.org/licenses/by-sa/4.0/',
  bySa20: 'https://creativecommons.org/licenses/by-sa/2.0/',
  bySa20Kr: 'https://creativecommons.org/licenses/by-sa/2.0/kr/',
  by40: 'https://creativecommons.org/licenses/by/4.0/',
  cc0: 'https://creativecommons.org/publicdomain/zero/1.0/',
};

export const MANDI_CATALOG = Object.freeze([
  {
    id: 'wheat',
    name: 'Wheat',
    localName: 'Gehun',
    category: 'cereals',
    image: '/grains/wheat.webp',
    imageAlt: 'Close-up of wheat grains',
    credit: { author: 'zandland', license: 'CC BY-SA 3.0', licenseUrl: CC.bySa30, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Wheatberries.jpg' },
  },
  {
    id: 'paddy',
    name: 'Paddy (Dhan)',
    localName: 'Dhan',
    category: 'cereals',
    image: '/grains/paddy.webp',
    imageAlt: 'Unhusked paddy grains spread out to dry',
    credit: { author: 'Sengai Podhuvan', license: 'CC BY-SA 3.0', licenseUrl: CC.bySa30, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Paddy.JPG' },
  },
  {
    id: 'rice',
    name: 'Rice',
    localName: 'Chawal',
    category: 'cereals',
    image: '/grains/rice.webp',
    imageAlt: 'Raw white rice grains close-up',
    credit: { author: 'Tesleemah', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Raw_rice.jpg' },
  },
  {
    id: 'maize',
    name: 'Maize',
    localName: 'Makka',
    category: 'cereals',
    image: '/grains/maize.webp',
    imageAlt: 'Golden maize kernels close-up',
    credit: { author: 'Andrey Butko', license: 'CC BY-SA 3.0', licenseUrl: CC.bySa30, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Ab_food_06.jpg' },
  },
  {
    id: 'jowar',
    name: 'Jowar',
    localName: 'Sorghum',
    category: 'cereals',
    image: '/grains/jowar.webp',
    imageAlt: 'Sorghum (jowar) grain head on the plant',
    credit: { author: 'J. Akhil J', license: 'CC BY 4.0', licenseUrl: CC.by40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Jowar.jpg' },
  },
  {
    id: 'bajra',
    name: 'Bajra',
    localName: 'Pearl millet',
    category: 'cereals',
    image: '/grains/bajra.webp',
    imageAlt: 'Pearl millet (bajra) grains in a bowl',
    credit: { author: 'Sznu', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Pearl_millet_grain.jpg' },
  },
  {
    id: 'ragi',
    name: 'Ragi',
    localName: 'Finger millet',
    category: 'cereals',
    image: '/grains/ragi.webp',
    imageAlt: 'Ragi (finger millet) grains in a plate',
    credit: { author: 'Gaurav Dhwaj Khadka', license: 'CC BY 4.0', licenseUrl: CC.by40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Finger_millet.jpg' },
  },
  {
    id: 'kodo',
    name: 'Kodo Millet',
    localName: 'Kodo',
    category: 'cereals',
    image: '/grains/kodo.webp',
    imageAlt: 'Kodo millet grains in bowls',
    credit: { author: 'Tonynirappathu', license: 'CC BY 4.0', licenseUrl: CC.by40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Kodo_Millet.jpg' },
  },
  {
    id: 'kutki',
    name: 'Kutki',
    localName: 'Little millet',
    category: 'cereals',
    image: '/grains/kutki.webp',
    imageAlt: 'Little millet (kutki) grains in bowls',
    credit: { author: 'Tonynirappathu', license: 'CC BY 4.0', licenseUrl: CC.by40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Little_Millet.jpg' },
  },
  {
    id: 'barley',
    name: 'Barley',
    localName: 'Jau',
    category: 'cereals',
    image: '/grains/barley.webp',
    imageAlt: 'Barley grains on a dark surface',
    credit: { author: '국립국어원 (National Institute of Korean Language)', license: 'CC BY-SA 2.0 kr', licenseUrl: CC.bySa20Kr, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Barley_grains.jpg' },
  },
  {
    id: 'chana',
    name: 'Bengal Gram',
    localName: 'Chana',
    category: 'pulses',
    image: '/grains/chana.webp',
    imageAlt: 'Chickpea (chana) grains',
    credit: { author: 'איתן פרמן', license: 'Public domain', licenseUrl: '', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Chickpea_grains.jpg' },
  },
  {
    id: 'tur',
    name: 'Arhar (Tur)',
    localName: 'Tur',
    category: 'pulses',
    image: '/grains/tur.webp',
    imageAlt: 'Whole dried pigeon peas (tur) on a white surface',
    credit: { author: 'David E Mead', license: 'CC0 1.0', licenseUrl: CC.cc0, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Pigeon_peas_dried_(cropped).jpg' },
  },
  {
    id: 'urad',
    name: 'Black Gram',
    localName: 'Urad',
    category: 'pulses',
    image: '/grains/urad.webp',
    imageAlt: 'Black gram (urad) seeds close-up',
    credit: { author: 'Sanjay Acharya', license: 'CC BY-SA 3.0', licenseUrl: CC.bySa30, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Black_gram.jpg' },
  },
  {
    id: 'moong',
    name: 'Green Gram',
    localName: 'Moong',
    category: 'pulses',
    image: '/grains/moong.webp',
    imageAlt: 'Green gram (moong) beans',
    credit: { author: 'Ivar Leidus', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Mung_beans_(Vigna_radiata).jpg' },
  },
  {
    id: 'masur',
    name: 'Lentil',
    localName: 'Masoor',
    category: 'pulses',
    image: '/grains/masur.webp',
    imageAlt: 'Three types of lentils, including orange masoor dal',
    credit: { author: 'Justinc', license: 'CC BY-SA 2.0', licenseUrl: CC.bySa20, sourceUrl: 'https://commons.wikimedia.org/wiki/File:3_types_of_lentil.jpg' },
  },
  {
    id: 'matar',
    name: 'Field Pea',
    localName: 'Matar',
    category: 'pulses',
    image: '/grains/matar.webp',
    imageAlt: 'Dried yellow field peas',
    credit: { author: 'Billjones94', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Raw_(dried)_yellow_peas.jpg' },
  },
  {
    id: 'lobia',
    name: 'Cowpea',
    localName: 'Lobia',
    category: 'pulses',
    image: '/grains/lobia.webp',
    imageAlt: 'Cowpea (lobia) seeds',
    credit: { author: 'Shagil Kannur', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Seeds_of_Cowpea_at_Attappady_in_Kerala.jpg' },
  },
  {
    id: 'sem',
    name: 'Field Bean',
    localName: 'Sem',
    category: 'pulses',
    image: '/grains/sem.webp',
    imageAlt: 'Field bean (sem) seeds',
    credit: { author: 'Shagil Kannur', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Seeds_of_Lablab_purpureus_at_Attappady_in_Kerala_.jpg' },
  },
  {
    id: 'guar',
    name: 'Guar Seed',
    localName: 'Gwar',
    category: 'pulses',
    image: '/grains/guar.webp',
    imageAlt: 'Guar (cluster bean) seeds',
    credit: { author: 'Ton Rulkens', license: 'CC BY-SA 2.0', licenseUrl: CC.bySa20, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Guar_seeds_(7856427394).jpg' },
  },
  {
    id: 'groundnut',
    name: 'Groundnut',
    localName: 'Moongfali',
    category: 'oilseeds',
    image: '/grains/groundnut.webp',
    imageAlt: 'Peanuts in shell and shelled groundnut kernels',
    credit: { author: 'Ivar Leidus', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Peanuts_(Arachis_hypogaea)_-_in_shell,_shell_cracked_open,_shelled,_peeled.jpg' },
  },
  {
    id: 'mustard',
    name: 'Mustard',
    localName: 'Sarson',
    category: 'oilseeds',
    image: '/grains/mustard.webp',
    imageAlt: 'Mustard seeds close-up',
    credit: { author: 'Sanjay Acharya', license: 'CC BY-SA 3.0', licenseUrl: CC.bySa30, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Sa_yellow_mustard.jpg' },
  },
  {
    id: 'soybean',
    name: 'Soybean',
    localName: 'Soyabean',
    category: 'oilseeds',
    image: '/grains/soybean.webp',
    imageAlt: 'Soybean seeds with a metal scoop',
    credit: { author: '維基小霸王', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Soybeans_01.jpg' },
  },
  {
    id: 'til',
    name: 'Sesamum',
    localName: 'Til',
    category: 'oilseeds',
    image: '/grains/til.webp',
    imageAlt: 'White sesame (til) seeds close-up',
    credit: { author: 'Sanjay Acharya', license: 'CC BY-SA 3.0', licenseUrl: CC.bySa30, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Sa_white_sesame_seeds.jpg' },
  },
  {
    id: 'sunflower',
    name: 'Sunflower',
    localName: 'Surajmukhi',
    category: 'oilseeds',
    image: '/grains/sunflower.webp',
    imageAlt: 'Striped sunflower seeds close-up',
    credit: { author: 'Bobyellow', license: 'CC BY-SA 4.0', licenseUrl: CC.bySa40, sourceUrl: 'https://commons.wikimedia.org/wiki/File:Whole_Sunflower_seed.jpg' },
  },
  {
    id: 'castor',
    name: 'Castor',
    localName: 'Arandi',
    category: 'oilseeds',
    image: '/grains/castor.webp',
    imageAlt: 'Castor seeds close-up',
    credit: { author: 'Unknown author', license: 'Public domain', licenseUrl: '', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Castor_beans.jpg' },
  },
]);

export const MANDI_STATE_IDS = new Set(MANDI_STATES.map((state) => state.id));
export const MANDI_ITEM_IDS = Object.freeze(MANDI_CATALOG.map((item) => item.id));

// Calendar bounds for fetching one day's Mandi board. The upper bound is the
// newest date present in the data.gov.in feed (the anchor discovered at runtime).
export const MANDI_MIN_DATE = '2000-01-01';

export function isValidMandiDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function mandiStateName(stateId) {
  return MANDI_STATES.find((state) => state.id === stateId)?.name || '';
}

export function mandiItemById(itemId) {
  return MANDI_CATALOG.find((item) => item.id === itemId) || null;
}

// ---------------------------------------------------------------------------
// data.gov.in name matching
// ---------------------------------------------------------------------------

function normalizeStateKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .replace(/^the /, '');
}

const STATE_IDS_BY_NAME = new Map();
for (const state of MANDI_STATES) {
  if (state.id === 0) continue;
  STATE_IDS_BY_NAME.set(normalizeStateKey(state.name), [state.id]);
}
// Spellings used by Agmarknet / data.gov.in that differ from the labels above.
const STATE_NAME_ALIASES = [
  ['andaman and nicobar', [35]],
  ['delhi', [7]],
  ['keralam', [32]],
  ['orissa', [21]],
  ['pondicherry', [34]],
  ['uttaranchal', [5]],
  ['chattisgarh', [22]],
  ['daman and diu', [25]],
  ['dadra and nagar haveli', [26]],
  ['dadra and nagar haveli and daman and diu', [25, 26]],
];
for (const [name, ids] of STATE_NAME_ALIASES) STATE_IDS_BY_NAME.set(name, ids);

export function matchMandiStateIds(name) {
  const ids = STATE_IDS_BY_NAME.get(normalizeStateKey(name));
  return ids ? [...ids] : [];
}

function normalizeCommodityKey(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const hasSplitForm = (name) => /\bdal\b/.test(name) || /\bsplit\b/.test(name);

// Each rule maps an Agmarknet commodity name onto one catalog item. Pulses list
// both whole grain and dal/split forms; whole rows are primary and split rows
// are secondary so a state uses dal only when no whole grain is listed.
const COMMODITY_MATCHERS = [
  { id: 'wheat', test: (name) => /^wheat\b/.test(name) },
  { id: 'paddy', test: (name) => /^paddy\b/.test(name) },
  { id: 'rice', test: (name) => /^rice\b/.test(name) && !/bran/.test(name) },
  { id: 'maize', test: (name) => /^maize\b/.test(name) },
  { id: 'jowar', test: (name) => /^(jowar|sorghum)\b/.test(name) },
  { id: 'bajra', test: (name) => /^(bajra|pearl millet)\b/.test(name) },
  { id: 'ragi', test: (name) => /^(ragi|finger millet)\b/.test(name) },
  { id: 'kodo', test: (name) => /^(kodo|kodra|varagu)\b/.test(name) },
  { id: 'kutki', test: (name) => /^(kutki|little millet|samai)\b/.test(name) },
  { id: 'barley', test: (name) => /^barley\b/.test(name) },
  {
    id: 'chana',
    test: (name) => /^(bengal gram|gram|chana|kabuli chana)\b/.test(name) && !/\braw\b/.test(name),
    secondary: hasSplitForm,
  },
  {
    id: 'tur',
    test: (name) => /^(red gram|arhar|tur|pigeon pea|pegeon pea)\b/.test(name) && !/fali/.test(name),
    secondary: hasSplitForm,
  },
  {
    id: 'urad',
    test: (name) => /^(black gram|urad)\b/.test(name),
    secondary: hasSplitForm,
  },
  {
    id: 'moong',
    test: (name) => /^(green gram|moong)\b/.test(name),
    secondary: hasSplitForm,
  },
  {
    id: 'masur',
    test: (name) => /^(lentil|masur|masoor)\b/.test(name),
    secondary: hasSplitForm,
  },
  {
    id: 'matar',
    test: (name) => /^(field pea|matar)\b/.test(name)
      || /^peas\s*[(,]\s*dry/.test(name)
      || /^dry peas\b/.test(name),
  },
  { id: 'lobia', test: (name) => /^(lobia|karamani)\b/.test(name) || /^cowpea\s*\(\s*lobia/.test(name) },
  { id: 'sem', test: (name) => /^(field bean|sem)\b/.test(name) },
  { id: 'guar', test: (name) => /^(guar seed|cluster bean seed)\b/.test(name) },
  {
    id: 'groundnut',
    test: (name) => /^ground\s?nut\b/.test(name) && !/\boil\b/.test(name),
    secondary: (name) => /pods?\b/.test(name) || hasSplitForm(name),
  },
  { id: 'mustard', test: (name) => /^mustard\b/.test(name) && !/\boil\b/.test(name) },
  { id: 'soybean', test: (name) => /^soy(a)?bean\b/.test(name) },
  { id: 'til', test: (name) => /^(sesamum|sesame|til)\b/.test(name) },
  { id: 'sunflower', test: (name) => /^sunflower\b/.test(name) && !/\boil\b/.test(name) },
  { id: 'castor', test: (name) => /^castor( seed)?\b/.test(name) },
];

export function matchMandiCommodity(name) {
  const normalized = normalizeCommodityKey(name);
  if (!normalized) return null;
  for (const rule of COMMODITY_MATCHERS) {
    if (!rule.test(normalized)) continue;
    return {
      itemId: rule.id,
      form: rule.secondary?.(normalized) ? 'secondary' : 'primary',
    };
  }
  return null;
}

export function matchMandiItemId(name) {
  return matchMandiCommodity(name)?.itemId || null;
}
