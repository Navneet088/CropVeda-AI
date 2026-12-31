// Mandi Bhav client helpers: state list (mirrors server/src/services/mandiCatalog.js),
// basket persistence (ids + quintals only, never prices), and Indian number/date formatting.
import { intlLocale } from '../i18n/locale.js';

export const MANDI_STATES = [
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
];

export const MANDI_CATEGORIES = [
  { id: 'all', label: 'All anaaj' },
  { id: 'cereals', label: 'Cereals & millets' },
  { id: 'pulses', label: 'Pulses' },
  { id: 'oilseeds', label: 'Oilseeds' },
];

export const MANDI_CATEGORY_LABELS = {
  cereals: 'Cereals & millets',
  pulses: 'Pulses',
  oilseeds: 'Oilseeds',
};

export const MANDI_ITEM_IDS = [
  'wheat', 'paddy', 'rice', 'maize', 'jowar', 'bajra', 'ragi', 'barley',
  'chana', 'tur', 'urad', 'moong', 'masur',
  'groundnut', 'mustard', 'soybean', 'til', 'sunflower',
];

export const MANDI_BASKET_KEY = 'cropveda.mandiBasket.v1';
export const MANDI_MAX_QUINTALS = 10000;

export function sanitizeBasket(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!MANDI_ITEM_IDS.includes(id)) continue;
    const qty = Number(value);
    if (!Number.isInteger(qty) || qty < 1 || qty > MANDI_MAX_QUINTALS) continue;
    clean[id] = qty;
  }
  return clean;
}

export function loadBasket() {
  try {
    const raw = window.localStorage.getItem(MANDI_BASKET_KEY);
    if (!raw) return {};
    return sanitizeBasket(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveBasket(basket) {
  try {
    const clean = sanitizeBasket(basket);
    if (Object.keys(clean).length) {
      window.localStorage.setItem(MANDI_BASKET_KEY, JSON.stringify(clean));
    } else {
      window.localStorage.removeItem(MANDI_BASKET_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export function formatRupees(value, { decimals = null } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const maxDigits = decimals === null ? (Number.isInteger(num) ? 0 : 2) : decimals;
  return `₹${num.toLocaleString(intlLocale(), { maximumFractionDigits: maxDigits })}`;
}

export function formatQuintals(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString(intlLocale(), { maximumFractionDigits: 0 });
}

export function formatTonnes(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString(intlLocale(), { maximumFractionDigits: 1 });
}

export function formatFeedDate(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatFeedDateShort(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short' }).format(date);
}

export function dataAgeDays(dateStr, reference = new Date()) {
  if (!dateStr) return null;
  const then = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(then.getTime())) return null;
  const today = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  return Math.max(0, Math.round((today.getTime() - then.getTime()) / 86400000));
}

export function clampQuintals(value) {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num)) return null;
  if (num < 1 || num > MANDI_MAX_QUINTALS) return null;
  return num;
}
