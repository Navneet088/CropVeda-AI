// Formatting and small pure helpers for the Weather page. All functions are
// defensive so missing upstream values render as an em dash, never "NaN".
import { t } from '../i18n/index.jsx';
import { getLocale, intlLocale } from '../i18n/locale.js';

export function isNum(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function formatTemp(value) {
  return isNum(value) ? `${Math.round(value)}°` : '—';
}

export function formatTempC(value) {
  return isNum(value) ? `${Math.round(value)}°C` : '—';
}

export function formatDecimal(value, digits = 1) {
  if (!isNum(value)) return '—';
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

export function formatPercent(value) {
  return isNum(value) ? `${Math.round(value)}%` : '—';
}

export function formatRainMm(value) {
  return isNum(value) ? `${formatDecimal(value, 1)} mm` : '—';
}

export function formatWindKmh(value) {
  return isNum(value) ? `${Math.round(value)} km/h` : '—';
}

export function formatKm(value) {
  return isNum(value) ? `${formatDecimal(value, 1)} km` : '—';
}

export function formatHpa(value) {
  return isNum(value) ? `${Math.round(value)} hPa` : '—';
}

// Local hour label from a normalized Google displayDateTime ("2 PM"). Hindi
// reads the 24-hour clock ("14:00") so no English AM/PM leaks into the page.
export function hourLabel(local) {
  if (!local || !isNum(local.hours)) return '—';
  const hour = ((local.hours % 24) + 24) % 24;
  if (getLocale() === 'hi') return `${String(hour).padStart(2, '0')}:00`;
  const suffix = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12} ${suffix}`;
}

const TIME_FALLBACK = { hour: 'numeric', minute: '2-digit' };

// Format an instant in the farm's timezone, falling back to the browser zone.
export function farmTime(iso, timeZone, extra = {}) {
  if (typeof iso !== 'string' || !iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const options = { ...TIME_FALLBACK, ...extra };
  if (getLocale() === 'hi') options.hour12 = false;
  try {
    return new Intl.DateTimeFormat(intlLocale(), { ...options, timeZone: timeZone || undefined }).format(date);
  } catch {
    return new Intl.DateTimeFormat(intlLocale(), options).format(date);
  }
}

export function farmDateTime(iso, timeZone) {
  return farmTime(iso, timeZone, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

// Format a plain YYYY-MM-DD calendar date without timezone drift.
export function dateLabel(dateString, options = { day: 'numeric', month: 'short' }) {
  if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return '—';
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), { ...options, timeZone: 'UTC' }).format(date);
}

export function weekdayShort(dateString) {
  return dateLabel(dateString, { weekday: 'short' });
}

export function fullDateLabel(dateString) {
  return dateLabel(dateString, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function relativeUpdated(iso, nowMs = Date.now()) {
  const stamp = Date.parse(iso);
  if (Number.isNaN(stamp)) return t('recently');
  const minutes = Math.max(0, Math.round((nowMs - stamp) / 60000));
  if (minutes < 1) return t('just now');
  if (minutes < 60) return t('{minutes} min ago', { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('{hours} h ago', { hours });
  return t('over a day ago');
}

export function uvLevel(value) {
  if (!isNum(value)) return { label: '—', tone: 'neutral' };
  if (value < 3) return { label: t('Low'), tone: 'good' };
  if (value < 6) return { label: t('Moderate'), tone: 'warn' };
  if (value < 8) return { label: t('High'), tone: 'warn' };
  if (value < 11) return { label: t('Very high'), tone: 'bad' };
  return { label: t('Extreme'), tone: 'bad' };
}

// Google returns condition descriptions with mixed casing ("Partly cloudy",
// "Sunny"). Normalise to the dictionary key so Hindi gets the same wording.
const CONDITION_TEXT_KEYS = {
  'clear': 'Clear',
  'sunny': 'Sunny',
  'mostly clear': 'Mostly clear',
  'partly cloudy': 'Partly cloudy',
  'mostly cloudy': 'Mostly cloudy',
  'partly sunny': 'Partly sunny',
  'mostly sunny': 'Mostly sunny',
  'wintry mix': 'Wintry mix',
  'flurries': 'Flurries',
  'rain and snow': 'Rain and snow',
  'light rain showers': 'Light rain showers',
  'heavy rain showers': 'Heavy rain showers',
  'light rain shower': 'Light rain shower',
  'thunderstorms': 'Thunderstorms',
  'severe thunderstorms': 'Severe thunderstorms',
  'isolated thunderstorms': 'Isolated thunderstorms',
  'scattered thunderstorm': 'Scattered thunderstorm',
  'freezing drizzle': 'Freezing drizzle',
  'light freezing rain': 'Light freezing rain',
  'heavy freezing rain': 'Heavy freezing rain',
  'snow showers': 'Snow showers',
  'light snow showers': 'Light snow showers',
  'heavy snow showers': 'Heavy snow showers',
  'cloudy': 'Cloudy',
  'overcast': 'Overcast',
  'light rain': 'Light rain',
  'rain': 'Rain',
  'heavy rain': 'Heavy rain',
  'showers': 'Showers',
  'rain showers': 'Rain showers',
  'light showers': 'Light showers',
  'scattered showers': 'Scattered showers',
  'thunderstorm': 'Thunderstorm',
  'light thunderstorm': 'Light thunderstorm',
  'scattered thunderstorms': 'Scattered thunderstorms',
  'heavy thunderstorm': 'Heavy thunderstorm',
  'drizzle': 'Drizzle',
  'light drizzle': 'Light drizzle',
  'fog': 'Fog',
  'mist': 'Mist',
  'haze': 'Haze',
  'smoke': 'Smoke',
  'windy': 'Windy',
  'snow': 'Snow',
  'light snow': 'Light snow',
  'heavy snow': 'Heavy snow',
  'sleet': 'Sleet',
  'freezing rain': 'Freezing rain',
  'ice pellets': 'Ice pellets',
  'hail': 'Hail',
  'blizzard': 'Blizzard',
  'dust': 'Dust',
  'sand': 'Sand',
  'tornado': 'Tornado',
  'squall': 'Squall',
  'condition unavailable': 'Condition unavailable',
};

export function conditionLabel(condition, fallback = 'Current conditions') {
  const raw = typeof condition?.text === 'string' ? condition.text.trim() : '';
  if (!raw) return t(fallback);
  return t(CONDITION_TEXT_KEYS[raw.toLowerCase()] || raw);
}

export function moonPhaseLabel(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const label = value
    .trim()
    .toLowerCase()
    .split(/[_\s]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  return t(label);
}

export function severityMeta(severity) {
  if (severity === 'warning') return { label: t('Warning'), tone: 'bad' };
  if (severity === 'caution') return { label: t('Caution'), tone: 'warn' };
  return { label: t('Note'), tone: 'good' };
}

export function windDirectionText(wind) {
  if (!wind) return '';
  if (wind.short) return `${wind.short}`;
  return wind.cardinal ? String(wind.cardinal).slice(0, 3) : '';
}

export function compassDegrees(degrees) {
  return isNum(degrees) ? `${Math.round(degrees)}°` : '';
}
