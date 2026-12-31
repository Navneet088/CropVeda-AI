import dns from 'node:dns';
import { AppError } from '../errors.js';
import {
  buildAdvisories,
  buildRainOutlook,
  normalizeAlerts,
  normalizeCurrent,
  normalizeDaily,
  normalizeGeocodeResults,
  normalizeHistory,
  normalizeHourly,
  summarizeHistory,
} from './weatherNormalize.js';

// Prefer IPv4 when calling Google APIs: on some networks IPv6 attempts time out first.
dns.setDefaultResultOrder('ipv4first');

const WEATHER_BASE_URL = 'https://weather.googleapis.com/v1';

export const WEATHER_TTLS = Object.freeze({
  currentMs: 10 * 60 * 1000,
  hourlyMs: 30 * 60 * 1000,
  dailyMs: 60 * 60 * 1000,
  historyMs: 60 * 60 * 1000,
  alertsMs: 15 * 60 * 1000,
  geocodeMs: 24 * 60 * 60 * 1000,
});

const API_MESSAGES = Object.freeze({
  key_invalid: 'The Google Weather API key was rejected. Check GOOGLE_WEATHER_API_KEY on the server.',
  busy: 'The weather service is busy right now. Please try again in a little while.',
  unavailable: 'Weather data is not available right now. Please try again shortly.',
});

class UpstreamError extends Error {
  constructor(kind, message, { status = 0, endpoint = '' } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.kind = kind;
    this.status = status;
    this.endpoint = endpoint;
  }
}

export function toWeatherAppError(error) {
  if (error instanceof AppError) return error;
  const kind = error instanceof UpstreamError ? error.kind : 'unavailable';
  const code = kind === 'key_invalid'
    ? 'WEATHER_KEY_INVALID'
    : kind === 'busy'
      ? 'WEATHER_BUSY'
      : 'WEATHER_UNAVAILABLE';
  return new AppError(503, code, API_MESSAGES[kind] || API_MESSAGES.unavailable);
}

function classifyGoogleError(status, body) {
  const apiStatus = String(body?.error?.status || '').toUpperCase();
  const message = String(body?.error?.message || '').toLowerCase();
  if (status === 401 || status === 403 || apiStatus === 'PERMISSION_DENIED' || apiStatus === 'UNAUTHENTICATED') {
    return 'key_invalid';
  }
  if (status === 400 && /(api key|api_key|key not valid|key is invalid|key expired|not authorized|billing)/.test(`${message} ${apiStatus.toLowerCase()}`)) {
    return 'key_invalid';
  }
  if (status === 429 || apiStatus === 'RESOURCE_EXHAUSTED') return 'busy';
  return 'unavailable';
}

async function readJson(response) {
  try {
    const text = await response.text();
    if (!text) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function createTtlCache(maxEntries) {
  const store = new Map();
  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= Date.now()) {
        store.delete(key);
        return undefined;
      }
      // Refresh LRU position.
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    },
    set(key, value, ttlMs) {
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= maxEntries) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
    clear() {
      store.clear();
    },
    get size() {
      return store.size;
    },
  };
}

export function createWeatherService({
  config,
  logger = null,
  fetchImpl = globalThis.fetch,
  cacheMaxEntries = 400,
  ttlOverrides = {},
} = {}) {
  const apiKey = (config?.weather?.apiKey || '').trim();
  const timeoutMs = config?.weather?.timeoutMs || 12000;
  const geocodeUrl = config?.weather?.geocodeUrl || 'https://geocoding-api.open-meteo.com/v1/search';
  const ttls = { ...WEATHER_TTLS, ...ttlOverrides };
  const cache = createTtlCache(cacheMaxEntries);

  async function callGoogle(endpoint, params, cacheKey, ttlMs, { fresh = false, optional = false } = {}) {
    if (!fresh && cacheKey) {
      const hit = cache.get(cacheKey);
      if (hit !== undefined) {
        return {
          value: hit,
          cached: true,
          ...(hit && typeof hit === 'object' && hit.unsupported ? { unsupported: true } : {}),
        };
      }
    }

    const url = new URL(`${WEATHER_BASE_URL}${endpoint}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }
    url.searchParams.set('key', apiKey);

    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let response;
      let body;
      try {
        response = await fetchImpl(url.toString(), {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        body = await readJson(response);
      } catch (error) {
        lastError = new UpstreamError('unavailable', error?.message || 'Network failure', { endpoint });
        continue;
      }

      if (response.ok) {
        if (!body || typeof body !== 'object') {
          lastError = new UpstreamError('unavailable', 'Invalid JSON from Google Weather API', { status: response.status, endpoint });
          continue;
        }
        if (cacheKey) cache.set(cacheKey, body, ttlMs);
        return { value: body, cached: false };
      }

      if (optional && response.status === 404) {
        const value = { unsupported: true };
        if (cacheKey) cache.set(cacheKey, value, ttlMs);
        return { value, cached: false, unsupported: true };
      }

      const kind = classifyGoogleError(response.status, body);
      lastError = new UpstreamError(kind, `Google Weather API returned HTTP ${response.status}`, {
        status: response.status,
        endpoint,
      });
      // Retry only transient server failures; never retry bad keys or quota errors.
      if (kind === 'unavailable' && response.status >= 500) continue;
      break;
    }

    logger?.warn(
      { event: 'weather.upstream_failed', endpoint, kind: lastError?.kind || 'unavailable', status: lastError?.status || 0 },
      'Google Weather request failed',
    );
    throw lastError || new UpstreamError('unavailable', 'Request failed', { endpoint });
  }

  async function getOverview(location, { fresh = false } = {}) {
    if (!apiKey) {
      throw new AppError(503, 'WEATHER_NOT_CONFIGURED', 'Weather is not configured on this server yet.');
    }
    const latitude = Number(location?.latitude);
    const longitude = Number(location?.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      throw new AppError(400, 'VALIDATION_ERROR', 'The saved farm location is not valid. Pick your location again.');
    }

    const latParam = latitude.toFixed(4);
    const lonParam = longitude.toFixed(4);
    const baseKey = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
    const baseParams = {
      'location.latitude': latParam,
      'location.longitude': lonParam,
      unitsSystem: 'METRIC',
      languageCode: 'en',
    };

    const [currentRes, dailyRes, hourlyRes, historyRes, alertsRes] = await Promise.allSettled([
      callGoogle('/currentConditions:lookup', baseParams, `current:${baseKey}`, ttls.currentMs, { fresh }),
      callGoogle(
        '/forecast/days:lookup',
        { ...baseParams, days: '10', pageSize: '10' },
        `daily:${baseKey}`,
        ttls.dailyMs,
        { fresh },
      ),
      callGoogle(
        '/forecast/hours:lookup',
        { ...baseParams, hours: '24', pageSize: '24' },
        `hourly:${baseKey}`,
        ttls.hourlyMs,
        { fresh },
      ),
      callGoogle(
        '/history/hours:lookup',
        { ...baseParams, hours: '24', pageSize: '24' },
        `history:${baseKey}`,
        ttls.historyMs,
        { fresh },
      ),
      callGoogle(
        '/publicAlerts:lookup',
        { 'location.latitude': latParam, 'location.longitude': lonParam, languageCode: 'en', pageSize: '5' },
        `alerts:${baseKey}`,
        ttls.alertsMs,
        { fresh, optional: true },
      ),
    ]);

    // Current conditions, daily and hourly forecasts are required for a useful dashboard.
    const requiredFailure = [currentRes, dailyRes, hourlyRes].find((result) => result.status === 'rejected');
    if (requiredFailure) throw toWeatherAppError(requiredFailure.reason);

    if (historyRes.status === 'rejected' && historyRes.reason instanceof UpstreamError && historyRes.reason.kind === 'key_invalid') {
      throw toWeatherAppError(historyRes.reason);
    }

    const current = normalizeCurrent(currentRes.value.value);
    const daily = normalizeDaily(dailyRes.value.value);
    const hourly = normalizeHourly(hourlyRes.value.value);
    const hourlyHistory = historyRes.status === 'fulfilled' && !historyRes.value.unsupported
      ? normalizeHistory(historyRes.value.value)
      : [];
    const alerts = alertsRes.status === 'fulfilled' && !alertsRes.value.unsupported
      ? normalizeAlerts(alertsRes.value.value)
      : [];
    const alertsStatus = alertsRes.status === 'rejected'
      ? 'unavailable'
      : alertsRes.value.unsupported
        ? 'unsupported'
        : 'ok';

    const historySummary = summarizeHistory(hourlyHistory);
    const rainOutlook = buildRainOutlook(hourly);
    const advisories = buildAdvisories({ current, hourly, daily, historySummary });
    const timezone = (typeof current.timeZone === 'string' && current.timeZone)
      || (typeof location.timezone === 'string' && location.timezone)
      || 'Asia/Kolkata';

    return {
      location: { name: location.name, latitude, longitude, timezone },
      fetchedAt: new Date().toISOString(),
      cached: Boolean(currentRes.value.cached && dailyRes.value.cached && hourlyRes.value.cached),
      current,
      today: daily[0] || null,
      hourly,
      daily,
      hourlyHistory,
      historySummary,
      rainOutlook,
      alerts,
      alertsStatus,
      advisories,
      units: { temperature: '°C', wind: 'km/h', rain: 'mm', pressure: 'hPa', visibility: 'km' },
    };
  }

  async function searchLocations(query) {
    const normalized = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (normalized.length < 2) return [];
    const cacheKey = `geo:${normalized.toLowerCase()}`;
    const hit = cache.get(cacheKey);
    if (hit !== undefined) return hit;

    const url = new URL(geocodeUrl);
    url.searchParams.set('name', normalized);
    url.searchParams.set('count', '8');
    url.searchParams.set('language', 'en');
    url.searchParams.set('format', 'json');

    let data = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetchImpl(url.toString(), {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          lastError = new Error(`Geocoder returned HTTP ${response.status}`);
          if (response.status >= 500) continue;
          break;
        }
        data = await response.json();
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) {
      logger?.warn({ event: 'weather.geocode_failed', err: lastError?.message || 'Geocoding failed' }, 'location search failed');
      throw new AppError(503, 'WEATHER_SEARCH_UNAVAILABLE', 'Location search is not available right now. Please try again shortly.');
    }
    const results = normalizeGeocodeResults(data);
    cache.set(cacheKey, results, ttls.geocodeMs);
    return results;
  }

  return {
    configured: Boolean(apiKey),
    provider: 'google-weather',
    getOverview,
    searchLocations,
    clearCache: () => cache.clear(),
    get cacheSize() {
      return cache.size;
    },
  };
}
