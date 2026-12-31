import { intlLocale } from '../i18n/locale.js';

export function formatPct(value, digits = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return `${(num * 100).toFixed(digits)}%`;
}

export function formatScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'F';
  const letters = parts.slice(0, 2).map((part) => part[0]);
  return letters.join('').toUpperCase();
}

export function healthTone(status) {
  const key = String(status || '').toLowerCase();
  if (key === 'excellent' || key === 'good') return 'good';
  if (key === 'moderate') return 'warn';
  return 'bad';
}

const GOOD_PARAM = new Set(['optimal', 'normal', 'high']);
const WARN_PARAM = new Set(['moderate', 'medium']);

export function parameterTone(status, key) {
  const value = String(status || '').toLowerCase();
  // "High" is good for N, P, K and organic carbon, but not for salinity.
  if (key === 'electricalConductivity' && value === 'high') return 'bad';
  if (GOOD_PARAM.has(value)) return 'good';
  if (WARN_PARAM.has(value)) return 'warn';
  return 'bad';
}

export function formatFeatureValue(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  const sign = num > 0 ? '+' : num < 0 ? '−' : '';
  return `${sign}${Math.abs(num).toFixed(3)}`;
}

export function formatNumber(value, maxDigits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString(intlLocale(), { maximumFractionDigits: maxDigits });
}

export function formatBytes(bytes) {
  const mb = Number(bytes) / (1024 * 1024);
  if (!Number.isFinite(mb) || mb <= 0) return '5 MB';
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}
