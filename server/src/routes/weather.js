import { Router } from 'express';
import { AppError, badRequest, conflict, serviceUnavailable, unauthorized } from '../errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { formatZodError, weatherLocationSchema, weatherSearchQuerySchema } from '../validation.js';
import { buildWeatherContext } from '../services/weatherNormalize.js';
import { toWeatherAppError } from '../services/weather.js';

const NOT_CONFIGURED = 'Weather is not configured on this server yet. Add GOOGLE_WEATHER_API_KEY to the server environment and restart.';
const SEARCH_UNAVAILABLE = 'Location search is not available right now. Please try again shortly.';
const TIMEZONE_PATTERN = /^[A-Za-z0-9_+\-/]+$/;
const DAILY_LOG_LIMIT = 14;

function validTimeZone(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 64);
  if (!trimmed || !TIMEZONE_PATTERN.test(trimmed)) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: trimmed });
    return trimmed;
  } catch {
    return null;
  }
}

function locationKey(latitude, longitude) {
  return `${Number(latitude).toFixed(3)},${Number(longitude).toFixed(3)}`;
}

function publicLocation(location) {
  return {
    name: location.name,
    latitude: location.latitude,
    longitude: location.longitude,
    timezone: location.timezone,
  };
}

function sanitizeStoredLocation(raw, fallbackName) {
  if (!raw || typeof raw !== 'object') return null;
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  if (
    !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
  ) {
    return null;
  }
  const rawName = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '';
  const fallback = typeof fallbackName === 'string' && fallbackName.trim() ? fallbackName.trim() : '';
  const name = (rawName || fallback || 'Saved location').slice(0, 160);
  return {
    name,
    latitude: Number(latitude.toFixed(5)),
    longitude: Number(longitude.toFixed(5)),
    timezone: validTimeZone(raw.timezone) || 'Asia/Kolkata',
    key: typeof raw.key === 'string' && raw.key ? raw.key.slice(0, 40) : locationKey(latitude, longitude),
  };
}

function isoOrNull(value) {
  if (typeof value !== 'string' || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function dateText(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function finiteOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function dailyLogDto(row) {
  return {
    date: row.observed_date,
    locationName: row.location_name,
    minTempC: finiteOrNull(row.min_temp_c),
    maxTempC: finiteOrNull(row.max_temp_c),
    avgHumidity: finiteOrNull(row.avg_humidity),
    precipitationMm: finiteOrNull(row.precipitation_mm),
    maxWindKmh: finiteOrNull(row.max_wind_kmh),
    maxUv: finiteOrNull(row.max_uv),
    maxPrecipProbability: finiteOrNull(row.max_precip_probability),
    condition: {
      type: row.condition_type || 'UNKNOWN',
      text: row.condition_text || 'Condition unavailable',
    },
    sunrise: row.sunrise instanceof Date ? row.sunrise.toISOString() : row.sunrise || null,
    sunset: row.sunset instanceof Date ? row.sunset.toISOString() : row.sunset || null,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at || null,
  };
}

export function createWeatherRouter({ db, weather, ai, logger, limiters }) {
  const router = Router();

  router.use('/weather', requireAuth, limiters.weather, limiters.budgets.weather);

  async function loadUserLocation(userId) {
    const result = await db.query(
      "SELECT location, farm_context->'weatherLocation' AS weather_location FROM users WHERE id = $1",
      [userId],
    );
    const row = result.rows[0];
    if (!row) throw unauthorized();
    return {
      userLocation: typeof row.location === 'string' ? row.location.trim() : '',
      location: sanitizeStoredLocation(row.weather_location, row.location),
    };
  }

  async function upsertDailyLog(userId, location, weatherData) {
    const today = weatherData?.today || null;
    const history = Array.isArray(weatherData?.hourlyHistory) ? weatherData.hourlyHistory : [];
    const observedDate = dateText(today?.date)
      || dateText(weatherData?.hourly?.[0]?.date)
      || dateText(history[history.length - 1]?.date);
    if (!observedDate) return;
    const conditionType = String(
      today?.day?.condition?.type || weatherData?.current?.condition?.type || 'UNKNOWN',
    ).slice(0, 64);
    const conditionText = String(
      today?.day?.condition?.text || weatherData?.current?.condition?.text || 'Condition unavailable',
    ).slice(0, 200);
    await db.query(
      `INSERT INTO weather_daily_history (
         user_id, location_key, observed_date, location_name, latitude, longitude,
         min_temp_c, max_temp_c, avg_humidity, precipitation_mm, max_wind_kmh, max_uv,
         max_precip_probability, condition_type, condition_text, sunrise, sunset
       ) VALUES (
         $1, $2, $3::date, $4, $5, $6,
         $7, $8, $9, $10, $11, $12,
         $13, $14, $15, $16, $17
       )
       ON CONFLICT (user_id, location_key, observed_date) DO UPDATE SET
         location_name = EXCLUDED.location_name,
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         min_temp_c = EXCLUDED.min_temp_c,
         max_temp_c = EXCLUDED.max_temp_c,
         avg_humidity = EXCLUDED.avg_humidity,
         precipitation_mm = EXCLUDED.precipitation_mm,
         max_wind_kmh = EXCLUDED.max_wind_kmh,
         max_uv = EXCLUDED.max_uv,
         max_precip_probability = EXCLUDED.max_precip_probability,
         condition_type = EXCLUDED.condition_type,
         condition_text = EXCLUDED.condition_text,
         sunrise = EXCLUDED.sunrise,
         sunset = EXCLUDED.sunset,
         source = 'google_weather',
         updated_at = NOW()`,
      [
        userId,
        location.key,
        observedDate,
        location.name.slice(0, 160),
        location.latitude,
        location.longitude,
        finiteOrNull(today?.minTempC),
        finiteOrNull(today?.maxTempC),
        finiteOrNull(today?.humidity),
        finiteOrNull(today?.precipMm),
        finiteOrNull(today?.windSpeedMaxKmh),
        finiteOrNull(today?.uvIndexMax),
        finiteOrNull(today?.precipProbability),
        conditionType,
        conditionText,
        isoOrNull(today?.sunrise),
        isoOrNull(today?.sunset),
      ],
    );
  }

  async function listDailyLog(userId, locationKeyValue) {
    const result = await db.query(
      `SELECT observed_date::text AS observed_date, location_name, min_temp_c, max_temp_c, avg_humidity,
              precipitation_mm, max_wind_kmh, max_uv, max_precip_probability, condition_type,
              condition_text, sunrise, sunset, updated_at
       FROM weather_daily_history
       WHERE user_id = $1 AND location_key = $2
       ORDER BY observed_date DESC
       LIMIT $3`,
      [userId, locationKeyValue, DAILY_LOG_LIMIT],
    );
    return result.rows.map(dailyLogDto);
  }

  // -------------------------------------------------------------------------
  // Overview for the saved farm location
  // -------------------------------------------------------------------------

  router.get('/weather', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!weather.configured) {
      res.json({ configured: false, location: null, weather: null });
      return;
    }
    const { userLocation, location } = await loadUserLocation(req.session.userId);
    if (!location) {
      res.json({
        configured: true,
        location: null,
        suggestedQuery: userLocation.slice(0, 80),
        weather: null,
      });
      return;
    }

    const fresh = req.query.fresh === '1';
    let overview;
    try {
      overview = await weather.getOverview(location, { fresh });
    } catch (error) {
      throw toWeatherAppError(error);
    }

    let dailyLog = [];
    try {
      await upsertDailyLog(req.session.userId, location, overview);
      dailyLog = await listDailyLog(req.session.userId, location.key);
    } catch (error) {
      logger?.warn(
        { event: 'weather.daily_log_failed', err: error?.message, userId: req.session.userId },
        'could not update the weather daily log',
      );
    }

    res.json({
      configured: true,
      location: publicLocation(location),
      weather: { ...overview, dailyLog },
    });
  }));

  // -------------------------------------------------------------------------
  // Location search (Open-Meteo geocoder, proxied server-side)
  // -------------------------------------------------------------------------

  router.get('/weather/search', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!weather.configured) throw serviceUnavailable('WEATHER_NOT_CONFIGURED', NOT_CONFIGURED);
    const parsed = weatherSearchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw badRequest(
        'VALIDATION_ERROR',
        'Type a town, city or district name (at least 2 characters).',
        formatZodError(parsed.error),
      );
    }
    let results;
    try {
      results = await weather.searchLocations(parsed.data.q);
    } catch (error) {
      if (error instanceof AppError) throw error;
      logger?.warn({ event: 'weather.search_failed', err: error?.message }, 'weather location search failed');
      throw serviceUnavailable('WEATHER_SEARCH_UNAVAILABLE', SEARCH_UNAVAILABLE);
    }
    res.json({ results });
  }));

  // -------------------------------------------------------------------------
  // Save farm location
  // -------------------------------------------------------------------------

  router.put('/weather/location', validateBody(weatherLocationSchema), asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!weather.configured) throw serviceUnavailable('WEATHER_NOT_CONFIGURED', NOT_CONFIGURED);
    const { name, latitude, longitude } = req.validated;
    const location = {
      name: name.replace(/\s+/g, ' ').trim(),
      latitude: Number(latitude.toFixed(5)),
      longitude: Number(longitude.toFixed(5)),
      timezone: validTimeZone(req.validated.timezone) || 'Asia/Kolkata',
    };
    location.key = locationKey(location.latitude, location.longitude);
    const result = await db.query(
      `UPDATE users
       SET farm_context = COALESCE(farm_context, '{}'::jsonb) || jsonb_build_object('weatherLocation', $2::jsonb),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id`,
      [req.session.userId, JSON.stringify(location)],
    );
    if (!result.rows[0]) throw unauthorized();
    logger?.info(
      { event: 'weather.location_saved', userId: req.session.userId, latitude: location.latitude, longitude: location.longitude },
      'weather location saved',
    );
    res.json({ location: publicLocation(location) });
  }));

  // -------------------------------------------------------------------------
  // Weather field note (AI with rules fallback, not stored)
  // -------------------------------------------------------------------------

  router.post('/weather/explanation', limiters.ai, limiters.budgets.ai, asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!weather.configured) throw serviceUnavailable('WEATHER_NOT_CONFIGURED', NOT_CONFIGURED);
    const { location } = await loadUserLocation(req.session.userId);
    if (!location) {
      throw conflict('WEATHER_LOCATION_REQUIRED', 'Choose your farm location before asking for a weather note.');
    }
    let overview;
    try {
      overview = await weather.getOverview(location);
    } catch (error) {
      throw toWeatherAppError(error);
    }
    let crop = null;
    try {
      const cropResult = await db.query(
        `SELECT crop_result->>'recommendedCropLabel' AS crop
         FROM analyses
         WHERE user_id = $1 AND crop_result IS NOT NULL
         ORDER BY created_at DESC
         LIMIT 1`,
        [req.session.userId],
      );
      crop = cropResult.rows[0]?.crop || null;
    } catch (error) {
      logger?.warn({ event: 'weather.crop_context_failed', err: error?.message }, 'could not load crop context for weather note');
    }
    const context = buildWeatherContext({ location, weather: overview, crop });
    const explanation = await ai.generate('weather', context);
    logger?.info(
      { event: 'weather.explanation', userId: req.session.userId, aiSource: explanation.source },
      'weather field note generated',
    );
    res.json({ explanation });
  }));

  return router;
}
