import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/errors.js';
import { createWeatherService } from '../src/services/weather.js';
import {
  buildAdvisories,
  buildRainOutlook,
  buildWeatherContext,
  normalizeAlerts,
  normalizeCurrent,
  normalizeDaily,
  normalizeGeocodeResults,
  normalizeHistory,
  normalizeHourly,
  summarizeHistory,
} from '../src/services/weatherNormalize.js';
import { buildPrompt, buildRulesExplanation } from '../src/services/ai.js';
import {
  TEST_PASSWORD,
  cleanupTestUsers,
  createClient,
  createFakeAi,
  createHarness,
  uniquePrefix,
} from './helpers.js';

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const WEATHER_KEY = 'test-weather-key';

// ---------------------------------------------------------------------------
// Google Weather API shaped fixtures
// ---------------------------------------------------------------------------

function rawCurrent(overrides = {}) {
  return {
    timeZone: { id: 'Asia/Kolkata' },
    weatherCondition: { type: 'PARTLY_CLOUDY', description: { text: 'Partly cloudy', languageCode: 'en' } },
    temperature: { unit: 'CELSIUS', degrees: 28.5 },
    feelsLikeTemperature: { degrees: 30.2 },
    dewPoint: { degrees: 18.4 },
    heatIndex: { degrees: 30.2 },
    windChill: { degrees: 28.5 },
    precipitation: {
      probability: { type: 'RAIN', percent: 20 },
      qpf: { unit: 'MILLIMETERS', quantity: 0 },
      snowQpf: { unit: 'MILLIMETERS', quantity: 0 },
    },
    airPressure: { meanSeaLevelMillibars: 1008.2 },
    wind: {
      direction: { cardinal: 'WEST', degrees: 270 },
      speed: { unit: 'KILOMETERS_PER_HOUR', value: 9.5 },
      gust: { unit: 'KILOMETERS_PER_HOUR', value: 16.4 },
    },
    visibility: { unit: 'KILOMETERS', distance: 10 },
    currentConditionsHistory: {
      temperatureChange: { degrees: -1.2 },
      maxTemperature: { degrees: 33.1 },
      minTemperature: { degrees: 21.4 },
      qpf: { unit: 'MILLIMETERS', quantity: 2.4 },
      snowQpf: { quantity: 0 },
    },
    currentTime: '2026-12-29T11:00:00Z',
    isDaytime: true,
    relativeHumidity: 58,
    uvIndex: 7,
    thunderstormProbability: 12,
    cloudCover: 20,
    ...overrides,
  };
}

function rawHour(index, overrides = {}) {
  const hour = (11 + index) % 24;
  const dayOffset = Math.floor((11 + index) / 24);
  const day = 29 + dayOffset;
  const stamp = `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00+05:30`;
  return {
    interval: { startTime: stamp, endTime: stamp },
    displayDateTime: { year: 2026, month: 12, day, hours: hour, minutes: 0, seconds: 0, utcOffset: '19800s' },
    weatherCondition: { type: 'CLEAR', description: { text: 'Clear', languageCode: 'en' } },
    temperature: { degrees: 25 + (index % 5) },
    feelsLikeTemperature: { degrees: 26 + (index % 4) },
    dewPoint: { degrees: 15 },
    heatIndex: { degrees: 26 },
    windChill: { degrees: 25 },
    wetBulbTemperature: { degrees: 19 },
    relativeHumidity: 60,
    uvIndex: index % 12 === 5 ? 7 : 1,
    cloudCover: 25,
    thunderstormProbability: 5,
    precipitation: {
      probability: { type: 'RAIN', percent: 10 },
      qpf: { unit: 'MILLIMETERS', quantity: 0 },
      snowQpf: { unit: 'MILLIMETERS', quantity: 0 },
    },
    airPressure: { meanSeaLevelMillibars: 1008 },
    wind: {
      direction: { cardinal: 'WEST', degrees: 270 },
      speed: { unit: 'KILOMETERS_PER_HOUR', value: 8 + (index % 3) },
      gust: { unit: 'KILOMETERS_PER_HOUR', value: 12 + (index % 3) },
    },
    visibility: { unit: 'KILOMETERS', distance: 10 },
    iceThickness: { thickness: 0 },
    isDaytime: hour >= 6 && hour < 18,
    ...overrides,
  };
}

function rawDay(index, overrides = {}) {
  const day = 29 + index;
  const base = `2026-12-${String(day).padStart(2, '0')}`;
  return {
    interval: { startTime: `${base}T00:00:00+05:30`, endTime: `${base}T23:59:59+05:30` },
    displayDate: { year: 2026, month: 12, day },
    daytimeForecast: {
      weatherCondition: { type: 'SUNNY', description: { text: 'Sunny', languageCode: 'en' } },
      precipitation: {
        probability: { type: 'RAIN', percent: 20 },
        qpf: { unit: 'MILLIMETERS', quantity: 0.5 },
        snowQpf: { unit: 'MILLIMETERS', quantity: 0 },
      },
      wind: {
        direction: { cardinal: 'NORTHWEST', degrees: 315 },
        speed: { unit: 'KILOMETERS_PER_HOUR', value: 12 },
        gust: { unit: 'KILOMETERS_PER_HOUR', value: 20 },
      },
      relativeHumidity: 55,
      uvIndex: 7,
      thunderstormProbability: 10,
      cloudCover: 20,
    },
    nighttimeForecast: {
      weatherCondition: { type: 'CLEAR', description: { text: 'Clear', languageCode: 'en' } },
      precipitation: {
        probability: { type: 'RAIN', percent: 15 },
        qpf: { unit: 'MILLIMETERS', quantity: 0 },
        snowQpf: { unit: 'MILLIMETERS', quantity: 0 },
      },
      wind: {
        direction: { cardinal: 'WEST', degrees: 270 },
        speed: { unit: 'KILOMETERS_PER_HOUR', value: 6 },
        gust: { unit: 'KILOMETERS_PER_HOUR', value: 10 },
      },
      relativeHumidity: 75,
      uvIndex: 0,
      thunderstormProbability: 5,
      cloudCover: 15,
    },
    maxTemperature: { unit: 'CELSIUS', degrees: 31.5 },
    minTemperature: { unit: 'CELSIUS', degrees: 19.4 },
    feelsLikeMaxTemperature: { degrees: 33.2 },
    feelsLikeMinTemperature: { degrees: 19.0 },
    maxHeatIndex: { degrees: 33.2 },
    sunEvents: { sunriseTime: `${base}T07:05:00+05:30`, sunsetTime: `${base}T18:05:00+05:30` },
    moonEvents: { moonPhase: 'WAXING_GIBBOUS' },
    ...overrides,
  };
}

function rawAlert() {
  return {
    alertId: 'alert-1',
    eventType: 'HEAT_WAVE',
    alertTitle: { text: 'Heat wave advisory', languageCode: 'en' },
    severity: 'MODERATE',
    urgency: 'EXPECTED',
    certainty: 'LIKELY',
    areaName: 'Nashik',
    dataSource: { displayName: 'India Meteorological Department' },
    startTime: '2026-12-29T06:00:00Z',
    expirationTime: '2026-12-30T06:00:00Z',
    description: { text: 'Heat wave conditions are likely.' },
    instruction: [{ text: 'Avoid outdoor work around noon.' }],
  };
}

const GEOCODE_RESULTS = [
  { name: 'Nashik', admin1: 'Nebraska', country: 'United States', country_code: 'US', latitude: 41.0, longitude: -96.0, timezone: 'America/Chicago', population: 9000 },
  { name: 'Nashik', admin1: 'Maharashtra', country: 'India', country_code: 'IN', latitude: 19.9975, longitude: 73.7898, timezone: 'Asia/Kolkata', population: 1486053 },
  { name: 'Nashik', admin1: 'Maharashtra', country: 'India', country_code: 'IN', latitude: 19.9975, longitude: 73.7898, timezone: 'Asia/Kolkata', population: 1486053 },
  { name: 'Nashik', admin1: 'Gujarat', country: 'India', country_code: 'IN', latitude: 20.8019, longitude: 73.2015, timezone: 'Asia/Kolkata', population: 30000 },
  { name: 'Nashik', admin1: '', country: 'India', country_code: 'IN', latitude: 20.0, longitude: 73.5, timezone: 'Asia/Kolkata', population: 12000 },
];

const LOCATION = {
  name: 'Nashik, Maharashtra, India',
  latitude: 19.9975,
  longitude: 73.7898,
  timezone: 'Asia/Kolkata',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// Builds a real weather service backed by a fake fetch, so service and route
// tests never touch the network.
function createFakeBackedService({ mode = 'ok', key = WEATHER_KEY } = {}) {
  const calls = [];
  const service = createWeatherService({
    config: { weather: { apiKey: key, timeoutMs: 3000, geocodeUrl: GEOCODE_URL } },
    fetchImpl: async (url) => {
      const target = new URL(url);
      calls.push(target);
      if (target.hostname === 'geocoding-api.open-meteo.com') {
        if (mode === 'geocodeDown') return jsonResponse({ error: true }, 400);
        return jsonResponse({ results: GEOCODE_RESULTS });
      }
      const path = target.pathname;
      if (mode === 'keyInvalid') {
        return jsonResponse({ error: { status: 'PERMISSION_DENIED', message: 'API key not valid' } }, 403);
      }
      if (mode === 'busy') {
        return jsonResponse({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429);
      }
      if (path === '/v1/publicAlerts:lookup' && mode === 'alertsUnsupported') {
        return jsonResponse({ error: { status: 'NOT_FOUND', message: 'Information is not supported for this location.' } }, 404);
      }
      if (path === '/v1/history/hours:lookup' && mode === 'historyDown') {
        return jsonResponse({ error: { status: 'INTERNAL' } }, 500);
      }
      if (path === '/v1/currentConditions:lookup') return jsonResponse(rawCurrent());
      if (path === '/v1/forecast/days:lookup') return jsonResponse({ forecastDays: [rawDay(0), rawDay(1), rawDay(2)] });
      if (path === '/v1/forecast/hours:lookup') {
        return jsonResponse({ forecastHours: Array.from({ length: 24 }, (_, index) => rawHour(index)) });
      }
      if (path === '/v1/history/hours:lookup') {
        return jsonResponse({ historyHours: Array.from({ length: 24 }, (_, index) => rawHour(23 - index)) });
      }
      if (path === '/v1/publicAlerts:lookup') return jsonResponse({ weatherAlerts: [rawAlert()] });
      return jsonResponse({ error: { status: 'NOT_FOUND' } }, 404);
    },
  });
  return { service, calls };
}

// ---------------------------------------------------------------------------
// Normalizers, advisories and context
// ---------------------------------------------------------------------------

describe('weather normalizers', () => {
  test('normalizes Google current conditions', () => {
    const current = normalizeCurrent(rawCurrent());
    assert.equal(current.observedAt, '2026-12-29T11:00:00Z');
    assert.equal(current.isDaytime, true);
    assert.equal(current.timeZone, 'Asia/Kolkata');
    assert.deepEqual(current.condition, { type: 'PARTLY_CLOUDY', text: 'Partly cloudy' });
    assert.equal(current.temperatureC, 28.5);
    assert.equal(current.feelsLikeC, 30.2);
    assert.equal(current.dewPointC, 18.4);
    assert.equal(current.humidity, 58);
    assert.equal(current.uvIndex, 7);
    assert.equal(current.cloudCover, 20);
    assert.equal(current.thunderstormProbability, 12);
    assert.equal(current.pressureMb, 1008.2);
    assert.equal(current.visibilityKm, 10);
    assert.deepEqual(current.wind, {
      speedKmh: 9.5,
      gustKmh: 16.4,
      degrees: 270,
      cardinal: 'WEST',
      short: 'W',
      directionText: 'West',
    });
    assert.equal(current.precipitation.probabilityPercent, 20);
    assert.equal(current.precipitation.qpfMm, 0);
    assert.deepEqual(current.past24h, {
      minTempC: 21.4,
      maxTempC: 33.1,
      tempChangeC: -1.2,
      rainMm: 2.4,
      snowMm: 0,
    });
    assert.equal(normalizeCurrent(null).temperatureC, null);
    assert.equal(normalizeCurrent(null).condition.type, 'UNKNOWN');
  });

  test('normalizes daily forecasts by combining day and night parts', () => {
    const daily = normalizeDaily({ forecastDays: [rawDay(0), rawDay(1)] });
    assert.equal(daily.length, 2);
    const day = daily[0];
    assert.equal(day.date, '2026-12-29');
    assert.equal(day.maxTempC, 31.5);
    assert.equal(day.minTempC, 19.4);
    assert.equal(day.feelsLikeMaxC, 33.2);
    assert.equal(day.maxHeatIndexC, 33.2);
    assert.equal(day.day.condition.text, 'Sunny');
    assert.equal(day.night.condition.text, 'Clear');
    assert.equal(day.precipProbability, 20);
    assert.equal(day.precipMm, 0.5);
    assert.equal(day.uvIndexMax, 7);
    assert.equal(day.humidity, 65);
    assert.equal(day.thunderstormProbability, 10);
    assert.equal(day.windSpeedMaxKmh, 12);
    assert.equal(day.windGustMaxKmh, 20);
    assert.equal(day.sunrise, '2026-12-29T07:05:00+05:30');
    assert.equal(day.sunset, '2026-12-29T18:05:00+05:30');
    assert.equal(day.moonPhase, 'WAXING_GIBBOUS');
  });

  test('normalizes hourly forecasts, history order and summary', () => {
    const hourly = normalizeHourly({ forecastHours: [rawHour(0), rawHour(1)] });
    assert.equal(hourly.length, 2);
    assert.equal(hourly[0].local.hours, 11);
    assert.equal(hourly[0].local.utcOffsetSeconds, 19800);
    assert.equal(hourly[0].date, '2026-12-29');
    assert.equal(hourly[0].wind.short, 'W');
    assert.equal(hourly[0].wetBulbC, 19);

    // Google history arrives newest first; the service exposes it oldest first.
    const history = normalizeHistory({ historyHours: [rawHour(5), rawHour(4), rawHour(3)] });
    assert.deepEqual(history.map((hour) => hour.local.hours), [14, 15, 16]);

    const summary = summarizeHistory([
      normalizeHourly({ forecastHours: [rawHour(0)] })[0],
      {
        ...normalizeHourly({ forecastHours: [rawHour(1)] })[0],
        temperatureC: 30,
        humidity: 80,
        precipitation: { probabilityPercent: 90, qpfMm: 4.5 },
        wind: { speedKmh: 18, gustKmh: 31 },
        uvIndex: 9,
      },
      {
        ...normalizeHourly({ forecastHours: [rawHour(2)] })[0],
        temperatureC: 20,
        humidity: 70,
        precipitation: { probabilityPercent: 0, qpfMm: 0 },
        wind: { speedKmh: 10, gustKmh: 15 },
        uvIndex: 2,
      },
    ]);
    assert.equal(summary.hours, 3);
    assert.equal(summary.minTempC, 20);
    assert.equal(summary.maxTempC, 30);
    assert.equal(summary.avgTempC, (25 + 30 + 20) / 3);
    assert.equal(summary.avgHumidity, 70);
    assert.equal(summary.totalRainMm, 4.5);
    assert.equal(summary.maxWindKmh, 18);
    assert.equal(summary.maxGustKmh, 31);
    assert.equal(summary.maxUvIndex, 9);
    assert.equal(summary.rainHours, 1);

    const empty = summarizeHistory([]);
    assert.equal(empty.hours, 0);
    assert.equal(empty.totalRainMm, null);
  });

  test('normalizes official alerts with localized text', () => {
    const alerts = normalizeAlerts({ weatherAlerts: [rawAlert()] });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].id, 'alert-1');
    assert.equal(alerts[0].title, 'Heat wave advisory');
    assert.equal(alerts[0].severity, 'MODERATE');
    assert.equal(alerts[0].area, 'Nashik');
    assert.equal(alerts[0].sender, 'India Meteorological Department');
    assert.equal(alerts[0].description, 'Heat wave conditions are likely.');
    assert.equal(alerts[0].instruction, 'Avoid outdoor work around noon.');
  });

  test('orders geocoding results India first, removes duplicates and caps at 8', () => {
    const results = normalizeGeocodeResults({ results: GEOCODE_RESULTS });
    assert.equal(results.length, 4);
    assert.equal(results[0].countryCode, 'IN');
    assert.equal(results[0].name, 'Nashik, Maharashtra, India');
    assert.equal(results[0].place, 'Nashik');
    assert.equal(results[1].population, undefined);
    assert.equal(results.at(-1).countryCode, 'US');
    assert.deepEqual(results.map((item) => item.admin1), ['Maharashtra', 'Gujarat', null, 'Nebraska']);
  });

  test('builds the rain outlook from the next 24 hours', () => {
    const hourly = normalizeHourly({
      forecastHours: [
        rawHour(0),
        rawHour(1, { precipitation: { probability: { type: 'RAIN', percent: 60 }, qpf: { quantity: 0.8 } } }),
        rawHour(2, { precipitation: { probability: { type: 'RAIN', percent: 20 }, qpf: { quantity: 0 } } }),
      ],
    });
    const outlook = buildRainOutlook(hourly);
    assert.equal(outlook.maxProbability, 60);
    assert.equal(outlook.totalMm, 0.8);
    assert.equal(outlook.rainHours, 1);
    assert.equal(outlook.firstRain.index, 1);
    assert.equal(outlook.firstRain.probabilityPercent, 60);
    assert.equal(outlook.firstRain.local.hours, 12);
  });
});

describe('farmer advisories', () => {
  function stormHour(index) {
    if (index < 6) {
      return rawHour(index, {
        temperature: { degrees: 28 },
        relativeHumidity: 86,
        thunderstormProbability: 85,
        cloudCover: 90,
        precipitation: { probability: { type: 'RAIN', percent: 85 }, qpf: { quantity: 1.5 } },
        wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 25 }, gust: { value: 48 } },
      });
    }
    return rawHour(index, {
      temperature: { degrees: 26 },
      relativeHumidity: 78,
      thunderstormProbability: 20,
      cloudCover: 70,
      precipitation: { probability: { type: 'RAIN', percent: 30 }, qpf: { quantity: 0 } },
      wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 14 }, gust: { value: 22 } },
    });
  }

  test('prioritises rain, storm, heat, wind and disease risk in a severe spell', () => {
    const current = normalizeCurrent(rawCurrent({
      temperature: { degrees: 39 },
      feelsLikeTemperature: { degrees: 44 },
      relativeHumidity: 82,
      visibility: { distance: 0.6 },
      wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 24 }, gust: { value: 42 } },
    }));
    const hourly = normalizeHourly({ forecastHours: Array.from({ length: 24 }, (_, index) => stormHour(index)) });
    const daily = normalizeDaily({
      forecastDays: [
        rawDay(0, {
          maxTemperature: { degrees: 40 },
          minTemperature: { degrees: 27 },
          feelsLikeMaxTemperature: { degrees: 44 },
          maxHeatIndex: { degrees: 45 },
          daytimeForecast: {
            ...rawDay(0).daytimeForecast,
            uvIndex: 8,
            thunderstormProbability: 80,
          },
        }),
      ],
    });
    const historySummary = summarizeHistory(normalizeHistory({ historyHours: [rawHour(1)] }));

    const advisories = buildAdvisories({ current, hourly, daily, historySummary });
    assert.equal(advisories.length, 7);
    assert.deepEqual(advisories.map((item) => item.id), [
      'rain-expected',
      'thunderstorm-risk',
      'heat-severe',
      'spray-windy',
      'strong-wind',
      'uv-very-high',
      'fungal-risk',
    ]);
    for (const item of advisories) {
      assert.ok(item.title.length > 3);
      assert.ok(item.detail.length > 10);
      assert.ok(item.action.length > 10);
      assert.ok(item.window);
      assert.ok(['info', 'caution', 'warning'].includes(item.severity));
    }
    const ranks = advisories.map((item) => ({ warning: 0, caution: 1, info: 2 }[item.severity]));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
    assert.equal(advisories[0].severity, 'warning');
    assert.match(advisories[0].detail, /85%/);
    assert.match(advisories[0].detail, /9 mm/);

    const rainOutlook = buildRainOutlook(hourly);
    assert.equal(rainOutlook.totalMm, 9);
    assert.equal(rainOutlook.firstRain.index, 0);
  });

  test('recommends a dry spraying window and harvest drying in calm weather', () => {
    const current = normalizeCurrent(rawCurrent({
      wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 5 }, gust: { value: 8 } },
      relativeHumidity: 50,
      cloudCover: 20,
    }));
    const hourly = normalizeHourly({
      forecastHours: Array.from({ length: 24 }, (_, index) => rawHour(index, {
        temperature: { degrees: 26 },
        relativeHumidity: 50,
        cloudCover: 20,
        thunderstormProbability: 0,
        precipitation: { probability: { type: 'RAIN', percent: 5 }, qpf: { quantity: 0 } },
        wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 5 }, gust: { value: 8 } },
        uvIndex: 1,
      })),
    });
    const daily = normalizeDaily({
      forecastDays: [
        rawDay(0, {
          maxTemperature: { degrees: 30 },
          minTemperature: { degrees: 15 },
          feelsLikeMaxTemperature: { degrees: 30 },
          daytimeForecast: { ...rawDay(0).daytimeForecast, uvIndex: 9, thunderstormProbability: 0 },
        }),
      ],
    });
    const advisories = buildAdvisories({ current, hourly, daily, historySummary: summarizeHistory([]) });
    const ids = advisories.map((item) => item.id);
    assert.deepEqual(ids, ['uv-very-high', 'spray-window', 'irrigation-check', 'dry-window']);
    const dry = advisories.find((item) => item.id === 'dry-window');
    assert.equal(dry.category, 'harvest');
    assert.match(dry.title, /drying/i);
    assert.equal(advisories.some((item) => item.id === 'rain-expected'), false);
  });

  test('flags frost and low visibility on a cold foggy morning', () => {
    const current = normalizeCurrent(rawCurrent({
      temperature: { degrees: 6 },
      visibility: { distance: 0.5 },
      relativeHumidity: 92,
      wind: { direction: { cardinal: 'NORTH', degrees: 0 }, speed: { value: 4 }, gust: { value: 6 } },
      precipitation: { probability: { type: 'RAIN', percent: 0 }, qpf: { quantity: 0 } },
      cloudCover: 30,
    }));
    const hourly = normalizeHourly({
      forecastHours: Array.from({ length: 24 }, (_, index) => rawHour(index, {
        temperature: { degrees: 10 },
        relativeHumidity: 60,
        cloudCover: 20,
        thunderstormProbability: 0,
        precipitation: { probability: { type: 'RAIN', percent: 0 }, qpf: { quantity: 0 } },
        wind: { direction: { cardinal: 'NORTH', degrees: 0 }, speed: { value: 4 }, gust: { value: 6 } },
        uvIndex: 1,
        visibility: { distance: 10 },
      })),
    });
    const daily = normalizeDaily({
      forecastDays: [
        rawDay(0, {
          maxTemperature: { degrees: 12 },
          minTemperature: { degrees: -1 },
          feelsLikeMinTemperature: { degrees: -3 },
          daytimeForecast: { ...rawDay(0).daytimeForecast, uvIndex: 2, thunderstormProbability: 0 },
        }),
      ],
    });
    const advisories = buildAdvisories({ current, hourly, daily, historySummary: summarizeHistory([]) });
    assert.deepEqual(advisories.map((item) => item.id), [
      'frost-risk',
      'low-visibility',
      'spray-window',
      'irrigation-check',
      'dry-window',
    ]);
    assert.equal(advisories[0].severity, 'warning');

    // A milder cold night is a caution, not a frost warning.
    const mildDaily = normalizeDaily({
      forecastDays: [rawDay(0, { minTemperature: { degrees: 7 }, feelsLikeMinTemperature: { degrees: 6 } })],
    });
    const mild = buildAdvisories({ current, hourly, daily: mildDaily, historySummary: summarizeHistory([]) });
    assert.ok(mild.some((item) => item.id === 'cold-night' && item.severity === 'caution'));
    assert.equal(mild.some((item) => item.id === 'frost-risk'), false);
  });

  test('flags waterlogging irrigation advice after recent rain and thunder at night', () => {
    const current = normalizeCurrent(rawCurrent({
      wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 8 }, gust: { value: 12 } },
    }));
    const hourly = normalizeHourly({
      forecastHours: Array.from({ length: 24 }, (_, index) => rawHour(index, {
        precipitation: { probability: { type: 'RAIN', percent: 70 }, qpf: { quantity: 0.2 } },
        thunderstormProbability: 55,
        cloudCover: 80,
        relativeHumidity: 70,
        wind: { direction: { cardinal: 'WEST', degrees: 270 }, speed: { value: 8 }, gust: { value: 12 } },
      })),
    });
    const historySummary = summarizeHistory([{ precipitation: { qpfMm: 12 }, humidity: 80 }]);
    const advisories = buildAdvisories({ current, hourly, daily: [], historySummary });
    const ids = advisories.map((item) => item.id);
    assert.ok(ids.includes('rain-expected'));
    assert.ok(ids.includes('spray-rain'));
    assert.ok(ids.includes('thunderstorm-risk'));
    assert.ok(ids.includes('irrigation-hold'));
    assert.equal(advisories.find((item) => item.id === 'rain-expected').severity, 'caution');
  });

  test('handles an empty overview without crashing', () => {
    const advisories = buildAdvisories({});
    assert.ok(Array.isArray(advisories));
    assert.ok(advisories.length >= 1);
    assert.ok(advisories.every((item) => item.title && item.action));
    assert.ok(advisories.every((item) => item.titleHi && item.detailHi && item.actionHi && item.windowHi));
    assert.ok(advisories.every((item) => /[\u0900-\u097F]/.test(item.titleHi + item.actionHi)));
  });

  test('builds a compact, PII-free weather context for the field note', () => {
    const current = normalizeCurrent(rawCurrent());
    const hourly = normalizeHourly({ forecastHours: Array.from({ length: 24 }, (_, index) => rawHour(index)) });
    const daily = normalizeDaily({ forecastDays: [rawDay(0), rawDay(1), rawDay(2), rawDay(3)] });
    const weather = {
      location: LOCATION,
      current,
      today: daily[0],
      hourly,
      daily,
      historySummary: summarizeHistory([]),
      rainOutlook: buildRainOutlook(hourly),
      advisories: buildAdvisories({ current, hourly, daily }),
      alerts: normalizeAlerts({ weatherAlerts: [rawAlert()] }),
      units: { temperature: '°C' },
    };
    const context = buildWeatherContext({ location: LOCATION, weather, crop: 'Cotton' });
    assert.equal(context.location, LOCATION.name);
    assert.equal(context.current.temperatureC, 28.5);
    assert.equal(context.current.rainChancePercent, 20);
    assert.equal(context.nextDays.length, 3);
    assert.equal(context.advisories.length, weather.advisories.length);
    assert.ok(context.advisories.every((item) => item.titleHi && item.detailHi && item.actionHi && item.windowHi));
    assert.equal(context.advisories.some((item) => /[\u0900-\u097F]/.test(item.titleHi)), true);
    assert.equal(context.officialAlerts[0].title, 'Heat wave advisory');
    assert.equal(context.crop, 'Cotton');
    assert.ok(context.rainOutlook);
    assert.equal(JSON.stringify(context).includes('@'), false);
    assert.equal(JSON.stringify(context).includes('password'), false);
  });
});

// ---------------------------------------------------------------------------
// Weather service (fake fetch, real cache and error mapping)
// ---------------------------------------------------------------------------

describe('weather service', () => {
  test('fetches, normalizes, caches and refreshes the overview', async () => {
    const { service, calls } = createFakeBackedService();
    assert.equal(service.configured, true);
    const overview = await service.getOverview(LOCATION);
    assert.equal(calls.length, 5);
    assert.equal(overview.cached, false);
    assert.equal(overview.current.temperatureC, 28.5);
    assert.equal(overview.today.date, '2026-12-29');
    assert.equal(overview.daily.length, 3);
    assert.equal(overview.hourly.length, 24);
    assert.equal(overview.hourlyHistory.length, 24);
    assert.equal(overview.historySummary.hours, 24);
    assert.equal(overview.alerts.length, 1);
    assert.equal(overview.alertsStatus, 'ok');
    assert.equal(overview.rainOutlook.maxProbability, 10);
    assert.ok(overview.advisories.length >= 1);
    assert.equal(overview.location.name, LOCATION.name);
    assert.ok(!Number.isNaN(Date.parse(overview.fetchedAt)));
    assert.equal(service.cacheSize, 5);

    // Every Google call sends the key server-side with metric units and English text.
    const googleCalls = calls.filter((url) => url.hostname === 'weather.googleapis.com');
    assert.equal(googleCalls.length, 5);
    for (const url of googleCalls) {
      assert.equal(url.searchParams.get('key'), WEATHER_KEY);
      assert.equal(url.searchParams.get('languageCode'), 'en');
      if (url.pathname !== '/v1/publicAlerts:lookup') {
        assert.equal(url.searchParams.get('unitsSystem'), 'METRIC');
      }
    }

    const cached = await service.getOverview(LOCATION);
    assert.equal(calls.length, 5);
    assert.equal(cached.cached, true);
    assert.equal(JSON.stringify(cached).includes(WEATHER_KEY), false);

    const refreshed = await service.getOverview(LOCATION, { fresh: true });
    assert.equal(calls.length, 10);
    assert.equal(refreshed.cached, false);

    service.clearCache();
    assert.equal(service.cacheSize, 0);
  });

  test('degrades quietly when official alerts are unsupported for a location', async () => {
    const { service, calls } = createFakeBackedService({ mode: 'alertsUnsupported' });
    const overview = await service.getOverview(LOCATION);
    assert.equal(overview.alertsStatus, 'unsupported');
    assert.deepEqual(overview.alerts, []);
    assert.equal(overview.current.temperatureC, 28.5);

    // The unsupported result is cached too, so a reload does not hit alerts again.
    const again = await service.getOverview(LOCATION);
    assert.equal(again.alertsStatus, 'unsupported');
    assert.equal(calls.length, 5);
  });

  test('degrades quietly when the history feed fails, with one retry', async () => {
    const { service, calls } = createFakeBackedService({ mode: 'historyDown' });
    const overview = await service.getOverview(LOCATION);
    assert.equal(overview.historySummary.hours, 0);
    assert.deepEqual(overview.hourlyHistory, []);
    assert.equal(overview.alertsStatus, 'ok');
    assert.equal(overview.hourly.length, 24);
    const historyCalls = calls.filter((url) => url.pathname === '/v1/history/hours:lookup');
    assert.equal(historyCalls.length, 2);
  });

  test('maps invalid keys and quota errors to safe 503 errors without retrying', async () => {
    const invalid = createFakeBackedService({ mode: 'keyInvalid' });
    await assert.rejects(
      invalid.service.getOverview(LOCATION),
      (error) => {
        assert.ok(error instanceof AppError);
        assert.equal(error.status, 503);
        assert.equal(error.code, 'WEATHER_KEY_INVALID');
        assert.equal(error.message.includes(WEATHER_KEY), false);
        return true;
      },
    );
    assert.equal(invalid.calls.length, 5);

    const busy = createFakeBackedService({ mode: 'busy' });
    await assert.rejects(
      busy.service.getOverview(LOCATION),
      (error) => error instanceof AppError && error.status === 503 && error.code === 'WEATHER_BUSY',
    );
    assert.equal(busy.calls.length, 5);
  });

  test('reports an unconfigured service and rejects invalid coordinates', async () => {
    const unconfigured = createWeatherService({ config: { weather: { apiKey: '' } } });
    assert.equal(unconfigured.configured, false);
    await assert.rejects(
      unconfigured.getOverview(LOCATION),
      (error) => error instanceof AppError && error.code === 'WEATHER_NOT_CONFIGURED',
    );

    const { service } = createFakeBackedService();
    await assert.rejects(
      service.getOverview({ name: 'Bad', latitude: 120, longitude: 0 }),
      (error) => error instanceof AppError && error.code === 'VALIDATION_ERROR',
    );
  });

  test('searches and caches locations with the Open-Meteo geocoder', async () => {
    const { service, calls } = createFakeBackedService();
    const results = await service.searchLocations('  Nashik  ');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].hostname, 'geocoding-api.open-meteo.com');
    assert.equal(calls[0].searchParams.get('name'), 'Nashik');
    assert.equal(calls[0].searchParams.get('count'), '8');
    assert.equal(calls[0].searchParams.get('language'), 'en');
    assert.equal(calls[0].searchParams.get('format'), 'json');
    assert.equal(results[0].name, 'Nashik, Maharashtra, India');
    assert.equal(results[0].countryCode, 'IN');

    await service.searchLocations('nashik');
    assert.equal(calls.length, 1);
    assert.deepEqual(await service.searchLocations('x'), []);

    const down = createFakeBackedService({ mode: 'geocodeDown' });
    await assert.rejects(
      down.service.searchLocations('Nashik'),
      (error) => error instanceof AppError && error.code === 'WEATHER_SEARCH_UNAVAILABLE',
    );
  });
});

// ---------------------------------------------------------------------------
// Weather field note (AI rules fallback and prompt)
// ---------------------------------------------------------------------------

describe('weather field note rules', () => {
  const context = {
    location: 'Nashik, Maharashtra, India',
    current: {
      condition: 'Partly cloudy',
      temperatureC: 28.5,
      feelsLikeC: 30.2,
      humidity: 58,
      windKmh: 9.5,
      windGustKmh: 16.4,
      windDirection: 'West',
      rainChancePercent: 20,
    },
    today: {
      condition: 'Sunny',
      maxC: 31.5,
      minC: 19.4,
      rainChancePercent: 20,
    },
    next24h: { minTempC: 21, maxTempC: 31, maxGustKmh: 22 },
    rainOutlook: {
      maxProbability: 85,
      totalMm: 9,
      firstRain: { local: { hours: 14 }, probabilityPercent: 85 },
    },
    history24h: { minTempC: 21.4, maxTempC: 33.1, totalRainMm: 2.4, maxGustKmh: 30 },
    nextDays: [{ date: '2026-12-30', condition: 'Rain', maxC: 29, minC: 20, rainChancePercent: 70 }],
    advisories: [
      {
        severity: 'warning',
        title: 'Rain likely from 2 PM',
        detail: 'Rain is likely.',
        action: 'Delay spraying until after the rain.',
        window: 'Next 24 hours',
      },
    ],
    officialAlerts: [{ title: 'Heat wave advisory', area: 'Nashik', severity: 'MODERATE' }],
  };

  test('builds a valid rules-based weather note', () => {
    const note = buildRulesExplanation('weather', context, {});
    assert.equal(note.source, 'rules');
    assert.match(note.title, /Weather field note for Nashik/);
    assert.equal(note.sections.length, 4);
    assert.ok(note.sections.every((section) => section.heading && section.body.length > 15));
    assert.ok(note.actions.length >= 2);
    assert.match(note.sections[0].body, /29°C/);
    assert.match(note.sections[1].body, /2 PM/);
    assert.match(note.sections[2].body, /Delay spraying/);
    assert.match(note.sections[2].body, /Heat wave advisory/);
  });

  test('falls back gracefully for an empty context', () => {
    const note = buildRulesExplanation('weather', {});
    assert.equal(note.sections.length, 4);
    assert.ok(note.actions.length >= 1);
    assert.match(note.summary, /limited right now/i);
  });

  test('builds a weather prompt for the AI provider', () => {
    const prompt = buildPrompt('weather', context);
    assert.match(prompt, /Weather Field Note/);
    assert.match(prompt, /"location": "Nashik, Maharashtra, India"/);
    assert.match(prompt, /Return ONLY one JSON object/);
  });
});

// ---------------------------------------------------------------------------
// Weather routes with a real database and a fake-backed weather service
// ---------------------------------------------------------------------------

describe('weather routes (configured)', () => {
  let harness;
  let prefix;
  let client;
  let service;
  let calls;
  let fetchMode;
  const email = () => `${prefix}-farmer@cropveda.test`;

  before(async () => {
    // Recreate the fake-backed service with a switchable failure mode.
    fetchMode = 'ok';
    const state = { requests: [] };
    service = createWeatherService({
      config: { weather: { apiKey: WEATHER_KEY, timeoutMs: 3000, geocodeUrl: GEOCODE_URL } },
      fetchImpl: async (url) => {
        const target = new URL(url);
        state.requests.push(target);
        if (target.hostname === 'geocoding-api.open-meteo.com') return jsonResponse({ results: GEOCODE_RESULTS });
        if (fetchMode === 'keyInvalid') {
          return jsonResponse({ error: { status: 'PERMISSION_DENIED', message: 'API key not valid' } }, 403);
        }
        const path = target.pathname;
        if (path === '/v1/currentConditions:lookup') return jsonResponse(rawCurrent());
        if (path === '/v1/forecast/days:lookup') return jsonResponse({ forecastDays: [rawDay(0), rawDay(1), rawDay(2)] });
        if (path === '/v1/forecast/hours:lookup') {
          return jsonResponse({ forecastHours: Array.from({ length: 24 }, (_, index) => rawHour(index)) });
        }
        if (path === '/v1/history/hours:lookup') {
          return jsonResponse({ historyHours: Array.from({ length: 24 }, (_, index) => rawHour(23 - index)) });
        }
        if (path === '/v1/publicAlerts:lookup') return jsonResponse({ weatherAlerts: [rawAlert()] });
        return jsonResponse({ error: { status: 'NOT_FOUND' } }, 404);
      },
    });
    calls = state.requests;
    harness = await createHarness({ weather: service });
    prefix = uniquePrefix();
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('session config advertises weather and the API requires sign-in', async () => {
    const anonymous = createClient(harness.app);
    const boot = await anonymous.bootstrap();
    assert.equal(boot.body.config.weatherEnabled, true);
    const meta = await anonymous.get('/api/meta').expect(200);
    assert.equal(meta.body.weatherEnabled, true);

    const denied = await anonymous.get('/api/weather').expect(401);
    assert.equal(denied.body.error.code, 'UNAUTHENTICATED');

    client = createClient(harness.app);
    await client.bootstrap();
    const registered = await client.post('/api/auth/register', {
      fullName: 'Weather Tester',
      email: email(),
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);
  });

  test('returns a location prompt before any farm location is saved', async () => {
    await client.patch('/api/me', { location: 'Nashik, Maharashtra' }).expect(200);
    const res = await client.get('/api/weather').expect(200);
    assert.equal(res.body.configured, true);
    assert.equal(res.body.location, null);
    assert.equal(res.body.weather, null);
    assert.equal(res.body.suggestedQuery, 'Nashik, Maharashtra');
    assert.match(res.headers['cache-control'], /no-store/);
  });

  test('validates the saved location and requires CSRF', async () => {
    const noCsrf = await client.agent.put('/api/weather/location').send(LOCATION).expect(403);
    assert.equal(noCsrf.body.error.code, 'CSRF_TOKEN_INVALID');

    const bad = await client.agent.put('/api/weather/location')
      .set('X-CSRF-Token', client.csrf)
      .send({ ...LOCATION, latitude: 123 }).expect(400);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
    assert.ok(bad.body.error.fields.latitude);

    const extra = await client.agent.put('/api/weather/location')
      .set('X-CSRF-Token', client.csrf)
      .send({ ...LOCATION, key: 'hack' }).expect(400);
    assert.equal(extra.body.error.code, 'VALIDATION_ERROR');

    const saved = await client.agent.put('/api/weather/location')
      .set('X-CSRF-Token', client.csrf)
      .send(LOCATION).expect(200);
    assert.deepEqual(saved.body.location, {
      name: LOCATION.name,
      latitude: LOCATION.latitude,
      longitude: LOCATION.longitude,
      timezone: 'Asia/Kolkata',
    });
    const stored = await harness.db.query(
      "SELECT farm_context->'weatherLocation' AS loc FROM users WHERE email = $1",
      [email()],
    );
    assert.equal(stored.rows[0].loc.name, LOCATION.name);
    assert.equal(stored.rows[0].loc.latitude, LOCATION.latitude);
  });

  test('serves the full overview, caches upstream calls, and upserts one daily log row', async () => {
    const before = calls.length;
    const res = await client.get('/api/weather').expect(200);
    assert.equal(calls.length - before, 5);
    assert.equal(res.body.configured, true);
    assert.equal(res.body.location.name, LOCATION.name);
    const weather = res.body.weather;
    assert.equal(weather.current.temperatureC, 28.5);
    assert.equal(weather.hourly.length, 24);
    assert.equal(weather.daily.length, 3);
    assert.equal(weather.hourlyHistory.length, 24);
    assert.equal(weather.historySummary.hours, 24);
    assert.equal(weather.alerts.length, 1);
    assert.equal(weather.advisories.length >= 1, true);
    assert.equal(weather.dailyLog.length, 1);
    assert.equal(weather.dailyLog[0].date, '2026-12-29');
    assert.equal(weather.dailyLog[0].maxTempC, 31.5);
    assert.equal(weather.dailyLog[0].condition.text, 'Sunny');
    assert.equal(weather.dailyLog[0].locationName, LOCATION.name);
    assert.equal(JSON.stringify(res.body).includes(WEATHER_KEY), false);

    const rows = await harness.db.query(
      `SELECT h.observed_date::text AS observed_date, h.location_name, h.min_temp_c, h.max_temp_c,
              h.precipitation_mm, h.max_uv, h.condition_type
       FROM weather_daily_history h JOIN users u ON u.id = h.user_id
       WHERE u.email = $1`,
      [email()],
    );
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0].observed_date, '2026-12-29');
    assert.equal(rows.rows[0].max_temp_c, 31.5);
    assert.equal(rows.rows[0].max_uv, 7);
    assert.equal(rows.rows[0].condition_type, 'SUNNY');

    // Cached reload: no upstream calls, still one log row.
    const cached = await client.get('/api/weather').expect(200);
    assert.equal(calls.length - before, 5);
    assert.equal(cached.body.weather.cached, true);
    assert.equal(cached.body.weather.dailyLog.length, 1);
    const count = await harness.db.query(
      `SELECT COUNT(*)::int AS n FROM weather_daily_history h JOIN users u ON u.id = h.user_id WHERE u.email = $1`,
      [email()],
    );
    assert.equal(count.rows[0].n, 1);

    // Explicit refresh bypasses the in-memory cache.
    const fresh = await client.get('/api/weather?fresh=1').expect(200);
    assert.equal(calls.length - before, 10);
    assert.equal(fresh.body.weather.cached, false);
  });

  test('searches locations for the picker', async () => {
    const res = await client.get('/api/weather/search?q=Nashik').expect(200);
    assert.equal(res.body.results.length, 4);
    assert.equal(res.body.results[0].name, 'Nashik, Maharashtra, India');
    assert.equal(res.body.results[0].latitude, 19.9975);

    const bad = await client.get('/api/weather/search?q=x').expect(400);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
  });

  test('generates a weather field note with the AI service and no PII', async () => {
    const res = await client.post('/api/weather/explanation', {}).expect(200);
    assert.equal(res.body.explanation.title, 'weather field note');
    const ai = harness.ai;
    const call = ai.calls.at(-1);
    assert.equal(call.stage, 'weather');
    assert.equal(call.context.location, LOCATION.name);
    assert.equal(call.context.current.temperatureC, 28.5);
    assert.ok(call.context.advisories.length >= 1);
    assert.equal(JSON.stringify(call.context).includes(email()), false);
    assert.equal(JSON.stringify(call.context).includes('Weather Tester'), false);
    assert.equal(JSON.stringify(call.context).includes(WEATHER_KEY), false);

    const noCsrf = await client.agent.post('/api/weather/explanation').send({}).expect(403);
    assert.equal(noCsrf.body.error.code, 'CSRF_TOKEN_INVALID');
  });

  test('maps upstream key rejection to a safe 503 and keeps cached data usable', async () => {
    fetchMode = 'keyInvalid';
    const failed = await client.get('/api/weather?fresh=1').expect(503);
    assert.equal(failed.body.error.code, 'WEATHER_KEY_INVALID');
    assert.equal(failed.body.error.message.includes(WEATHER_KEY), false);
    fetchMode = 'ok';

    const cached = await client.get('/api/weather').expect(200);
    assert.equal(cached.body.weather.current.temperatureC, 28.5);
  });
});

describe('weather routes (unconfigured)', () => {
  let harness;
  let prefix;
  let ai;

  before(async () => {
    ai = createFakeAi();
    harness = await createHarness({ ai });
    prefix = uniquePrefix();
  });

  after(async () => {
    if (harness) {
      await cleanupTestUsers(harness.db, prefix).catch(() => {});
      await harness.cleanup();
    }
  });

  test('reports weather as disabled and returns 503 for weather actions', async () => {
    const client = createClient(harness.app);
    const boot = await client.bootstrap();
    assert.equal(boot.body.config.weatherEnabled, false);

    const registered = await client.post('/api/auth/register', {
      fullName: 'No Weather Tester',
      email: `${prefix}-nowx@cropveda.test`,
      password: TEST_PASSWORD,
    }).expect(201);
    client.setCsrf(registered.body.csrfToken);

    const overview = await client.get('/api/weather').expect(200);
    assert.deepEqual(overview.body, { configured: false, location: null, weather: null });

    const saved = await client.agent.put('/api/weather/location')
      .set('X-CSRF-Token', client.csrf)
      .send(LOCATION)
      .expect(503);
    assert.equal(saved.body.error.code, 'WEATHER_NOT_CONFIGURED');

    const search = await client.get('/api/weather/search?q=Nashik').expect(503);
    assert.equal(search.body.error.code, 'WEATHER_NOT_CONFIGURED');

    const note = await client.post('/api/weather/explanation', {}).expect(503);
    assert.equal(note.body.error.code, 'WEATHER_NOT_CONFIGURED');
    assert.equal(ai.calls.length, 0);
  });
});
