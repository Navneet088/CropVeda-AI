# Feature: Farm Weather

## Purpose

Gives each signed-in farmer a single place to check weather for their saved farm location and know what to do about it: current conditions, today at a glance, an hourly forecast and 10-day outlook, past 24 hours of weather, a growing daily log, official alerts where Google provides them, and plain-language field advisories (rain, spraying window, irrigation, heat, cold/frost, UV, thunderstorm, wind, fungal risk, harvest/drying window, visibility). A short AI field note ties the numbers together, and the Overview page shows a compact weather card.

The feature is powered by **Google Maps Platform Weather API v1** with a key supplied by the user in the server `.env`. The key is never sent to the browser.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `GOOGLE_WEATHER_API_KEY` | For weather | Google Maps Platform Weather API key (`AIza…`). Enable **Weather API** in the Google Cloud project and make sure billing/quota is available. Server-side only; never returned to clients or logged. |
| `GOOGLE_WETHER_API` | No | Legacy misspelled alias still accepted; the server logs a warning at boot asking to rename it to `GOOGLE_WEATHER_API_KEY`. |
| `WEATHER_TIMEOUT_MS` | No | Per-request timeout for each Google feed in milliseconds, 2000–60000 (default 12000). |

No key → `GET /api/weather` returns `{ configured: false }`, `/api/auth/session` and `/api/meta` report `weatherEnabled: false`, and the Weather page shows setup steps instead of a dashboard. Every other page keeps working.

To enable the feature: put the key in `.env`, restart the Node server (`npm start`), sign in and open **Weather** in the sidebar. The startup log line `CropVeda AI server listening` includes `weatherConfigured: true|false`. The database needs the `weather_daily_history` table (`npm run db:setup`, idempotent).

## How it works

1. **Location** — the first time, the Weather page asks for the farm location (town/city search). `GET /api/weather/search?q=` calls the free Open-Meteo geocoder **from the server**, keeps Indian results first, sorts by population, removes duplicate labels and returns at most 8 results. Picking one sends `PUT /api/weather/location` with `{ name, latitude, longitude, timezone }`; the server validates it strictly, normalises the timezone (default `Asia/Kolkata`), derives a `locationKey` (`"<lat to 3 dp>,<lon to 3 dp>"`) and saves `{ name, latitude, longitude, timezone, key }` under `users.farm_context.weatherLocation`. The location is reused on later visits; **Change** opens the picker again. If the profile has a `location` text, it prefills the search box as `suggestedQuery`.
2. **Overview** — `GET /api/weather` calls the weather service, which requests five Google endpoints in parallel (`Promise.allSettled`, metric units, `languageCode=en`):
   - `currentConditions:lookup`
   - `forecast/days:lookup` (10 days)
   - `forecast/hours:lookup` (24 hours)
   - `history/hours:lookup` (past 24 hours)
   - `publicAlerts:lookup` (optional)
3. **Normalisation** — `weatherNormalize.js` shapes Google's nested responses into one stable DTO (see [API.md](../API.md#weather)): `current`, `today`, `hourly[]`, `daily[]`, `hourlyHistory[]` (oldest first), `historySummary`, `rainOutlook`, `alerts[]`, `alertsStatus`, `advisories[]`, `units`, `fetchedAt`, `cached`, `location`. Each state uses the farm's local time (`local` parts from Google; all times are shown in the location's clock, not the browser's).
4. **Daily log** — after a successful overview, the route upserts one row in `weather_daily_history` for `(user, locationKey, local date)` with today's min/max temperature, average humidity, precipitation, max wind, max UV, max rain probability, condition, sunrise/sunset, and returns the latest 14 rows for that location as `weather.dailyLog`. A failure here is logged and does not break the response (`dailyLog: []`).
5. **Field note** — the page automatically calls `POST /api/weather/explanation` after each successful load (and on **Rewrite note**). The server builds a PII-free context (location label, shaped weather values, advisories including their Hindi fields, official alert titles, next 3 days, latest recommended crop label if any) and asks the AI service for the `weather` stage; the reply is bilingual (English top level plus validated `translations.hi`). If no AI provider is configured or the call fails, a deterministic bilingual rules note (English + Hindi, `weatherRules` + `weatherRulesHi`) is returned with `source: "rules"`. The note is not stored. `WeatherNote` renders the active app language, and its **Read in both languages** button / **Rewrite note** work the same way as on the analysis pages (see [i18n.md](i18n.md)); the button is disabled if an older note has no Hindi block.
6. **Overview card** — `WeatherPeek` on the dashboard loads `GET /api/weather` and shows the current temperature/condition, today's high/low, rain chance/amount, wind and the top actionable advisory, linking to `/weather`. If weather is not configured it shows a short setup prompt linking to `/weather`; if no farm location is saved it asks the user to choose one.

### Caching and upstream resilience

| Feed | Cache TTL (in memory) |
|---|---|
| Current conditions | 10 min |
| Hourly forecast | 30 min |
| Daily forecast | 60 min |
| Hourly history | 60 min |
| Public alerts | 15 min |
| Town search (geocoder) | 24 h |

- Caches share one per-process LRU map (max 400 entries); it is cleared on server restart. `?fresh=1` (the **Refresh** button) bypasses the weather caches.
- One retry is made on network errors and 5xx responses. `dns.setDefaultResultOrder('ipv4first')` avoids IPv6 stalls seen on some networks.
- Google error mapping: 401/403 → 503 `WEATHER_KEY_INVALID`; 429/quota → 503 `WEATHER_BUSY`; other errors/timeouts → 503 `WEATHER_UNAVAILABLE`. Bodies from Google are never forwarded to the browser; the key is never logged.
- Optional feeds degrade: a 404 from `publicAlerts` means the location is unsupported (`alertsStatus: "unsupported"`, no alerts shown, no error); other alert failures set `alertsStatus: "unavailable"`; history failures return `hourlyHistory: []` and an empty summary. Current/daily/hourly failures fail the request.
- Rate limits: weather routes 90 requests / 15 min per user; the field note also counts against the AI limiter (20 / 15 min per user).

## Advisories (deterministic, server-side)

`buildAdvisories` derives at most 7 items from the fetched values only, sorted `warning` → `caution` → `info`, then by category (`rain, storm, heat, cold, wind, spray, irrigation, uv, disease, harvest, visibility`). Each item is `{ id, category, severity, title, detail, action, window, titleHi, detailHi, actionHi, windowHi }`; the Hindi fields are emitted alongside the English ones by `weatherNormalize.js`, and the Weather page and weather field-note rules/context use the `*Hi` text when the app language is Hindi. Official Google alert text stays in its original language.

| ID | Severity | Trigger (from the fetched forecast/current values) | Typical action |
|---|---|---|---|
| `rain-expected` | caution; warning if ≥ 10 mm or ≥ 80% peak | Any of next 24 h has rain chance ≥ 50% or rain ≥ 0.5 mm | Delay top-dressing/spraying if rain ≥ 2 mm; cover produce, check drainage |
| `dry-window` | info | Max rain chance < 25% and total < 0.5 mm | Good window for spraying/field work; harvest/drying when humidity < 78% and cloud ≤ 60% (category `harvest`), else `rain` |
| `spray-windy` | warning | Current or next-6-h wind ≥ 20 km/h or gusts ≥ 35 km/h | Wait for calmer wind (< 12 km/h) |
| `spray-rain` | caution | Not windy, but next 6 h has rain chance ≥ 50% or rain ≥ 0.2 mm | Spray only if it can dry before rain |
| `spray-window` | info | Current wind ≤ 12 km/h and next-6-h wind ≤ 15 km/h and no rain signal | Spray in cooler morning/evening hours |
| `spray-breezy` | caution | Not windy and no rain signal, but wind above the calm thresholds | Low-drift nozzles, lower boom, calmer slot |
| `irrigation-hold` | info | Next 24 h rain ≥ 5 mm, or (chance ≥ 70% and rain ≥ 2 mm) | Check soil moisture after rain; skip next irrigation if root zone is wet |
| `irrigation-recent-rain` | info | Last 24 h recorded rain ≥ 5 mm (and no hold) | Check moisture 10–15 cm down before irrigating |
| `irrigation-high-demand` | caution | Today's heat measure ≥ 36°C or (high ≥ 34°C and 24-h average humidity < 40%) | Irrigate early morning/evening |
| `irrigation-check` | info | None of the above | Irrigate per crop stage; check top 15 cm |
| `heat-severe` | warning | Heat measure ≥ 42°C or high ≥ 40°C | Avoid field work 12–4 PM, irrigate early/late, mulch, shade cattle |
| `heat-stress` | caution | Heat measure ≥ 36°C (feels-like/heat index considered) | Morning/evening work, hydrate, irrigate before peak heat |
| `frost-risk` | warning | Night low (or feels-like low) ≤ 4°C | Protect nurseries/sensitive crops with covers or straw mulch |
| `cold-night` | caution | Night low ≤ 10°C | Cover seedlings, delay early-morning irrigation |
| `uv-very-high` | caution | Today's max UV index ≥ 8 | Avoid midday spraying/heavy work, cover up, drink water |
| `thunderstorm-risk` | caution; warning if ≥ 80% | Thunderstorm probability (today or next 24 h) ≥ 50% | Stay off open fields, secure equipment, switch off irrigation |
| `strong-wind` | caution; warning if gusts ≥ 55 km/h | Next 24 h gusts ≥ 40 km/h or sustained wind ≥ 25 km/h | Support tall crops, check nets/polyhouse, avoid spraying |
| `fungal-risk` | caution | 24-h average humidity ≥ 80% with average temperature 18–32°C | Scout for spots/blight/mildew, avoid overhead irrigation |
| `low-visibility` | caution | Visibility < 1 km now or in next 6 h | Delay travel/machinery movement |

Advisories are decision aids built from model/forecast values, not official warnings. Official public alerts from Google (when available) are shown separately above them.

## Weather page layout

Route `/weather` (auth required), nav item **Weather** after Overview. Header shows the page title, saved location chip (click to change) and **Refresh**. States:

- **Setup** — when `weatherEnabled` is false (or `configured: false`): explains adding `GOOGLE_WEATHER_API_KEY` to the server `.env` and restarting, with **Check again** (re-fetches the session config) and a preview of what the dashboard includes. The key is never entered in the UI.
- **Missing location** — when configured but no location saved: inline `LocationSearch` (prefilled with `suggestedQuery` when present) and a note about saving the farm location.
- **Loading** — spinner + skeleton cards. **Error** — `ErrorCard` with a code-specific hint for `WEATHER_KEY_INVALID`, `WEATHER_BUSY`, `WEATHER_UNAVAILABLE`. If a refresh fails while older data is on screen, an inline alert appears above the dashboard and the old data stays visible.
- **Loaded** (`WeatherDashboard`):
  1. **Hero + today** — dark green hero with condition icon, big temperature, feels-like, condition text, chips (rain chance, humidity, wind, UV, etc.) and a decorative field horizon; beside it the **Today** card with date, day/night conditions, high/low, sunrise/sunset, rain outlook callout (first rain window, peak chance, expected mm, rain hours) and facts (wind, gusts, UV, thunderstorm chance, humidity).
  2. **Official alerts** — only shown when Google returns public alerts, with severity/urgency tags, area, timing, description and safety instruction.
  3. **Advisories** — up to 7 cards with severity colour rail, icon, window chip, detail and recommended action; a calm empty state when none apply.
  4. **Weather field note** — `WeatherNote` panel auto-generated for the current location + fetch; loading, error with **Retry**, source badge (`AI-assisted · <model>` or `Agronomy guide`), summary, sections, actions, **Read in both languages** (shows Hindi and English together, disabled when the note has no Hindi block, shared state `cropveda.explainBoth`) and **Rewrite note** (hidden when `fallbackReason` is `not_configured`).
  5. **Hourly forecast** — next 24 hours as a scrollable strip (time, icon, temperature, rain chance, mm) plus an inline SVG temperature line + rain bar chart.
  6. **10-day outlook** — date/weekday, condition icon + label, rain chance and mm, relative temperature range bar, high/low, expandable details; footer explains the range.
  7. **Past 24 hours** — history chart (temperature line + rain bars) with summary stats (min/max/avg temperature, average humidity, total rain, peak wind/gust, max UV, rain hours, period).
  8. **Saved daily log** — table of the latest 14 days for this location (date, condition, min/max, rain, humidity, wind, UV); scrolls horizontally inside its wrapper on narrow screens.
  9. **All conditions** — grid of detail tiles (feels-like, dew point, pressure, visibility, cloud cover, UV, wind direction/gusts, humidity, thunderstorm chance, 24-hour change).
  10. **Footer** — data source/attribution and note that advisories are guidance; refresh timestamp.

Charts and icons are local (inline SVG and `lucide-react`), so the strict CSP (`connect-src 'self'`, `img-src 'self' data: blob:`) is unchanged.

**Hindi UI** — every Weather label, card, chart title, moon phase, relative time and advisory (via `titleHi`/`detailHi`/`actionHi`/`windowHi`) switches to Hindi with the app language. `conditionLabel()` in `web/src/lib/weather.js` maps normalised condition text to Hindi (`आंशिक बादल`, `बारिश`, `आंधी-तूफान`, …); Hindi hour labels use 24-hour format (`14:00`) and `formatTime` uses `hour12: false`; wind compass abbreviations (for example `WNW`) and geocoder place names (for example `Karnāl, Haryana, India`) stay in Latin script. Official alert titles/descriptions from Google are shown unchanged. Translations live in `web/src/i18n/hi/weather.js` and `web/src/i18n/hi/common.js`.

## History and the daily log

- **Past 24 hours (Google)** — `hourlyHistory[]` comes from Google's `history/hours:lookup` (newest-first upstream, reversed to oldest-first for charts). `historySummary` computes hours, min/max/avg temperature, average humidity, total rain (mm), max wind and gust, max UV, max rain probability, rain hour count (hours with ≥ 0.1 mm) and period start/end. Nothing is stored in PostgreSQL for this.
- **CropVeda AI daily log (PostgreSQL)** — `weather_daily_history` keeps one row per user, location key and local date. Each successful `GET /api/weather` for that location upserts today's row (values refreshed as the day's forecast updates; `updated_at` changes). The Weather page shows the latest 14 dates for the current location. Logging only happens when a signed-in user loads their weather (Weather page or Overview card); there is no background job. The table references `users(id)` with `ON DELETE CASCADE`, so removing a user row removes their log rows.

## Files involved

| File | Role |
|---|---|
| `server/src/services/weather.js` | Google Weather API client, Open-Meteo geocoder, TTL caches, retries, error mapping |
| `server/src/services/weatherNormalize.js` | Response normalisers, `summarizeHistory`, `buildRainOutlook`, `buildAdvisories` (English + `*Hi` fields), `buildWeatherContext` |
| `server/src/routes/weather.js` | Auth + rate-limited routes, location storage, daily log upsert/list, field note call |
| `server/src/services/ai.js` | `weather` prompt (bilingual contract), `weatherRules` fallback, provider handling |
| `server/src/services/aiHindi.js` | Hindi weather fallback note (inside `buildHindiRules('weather', …)`), Hindi condition/wind/clock helpers and vocabulary |
| `server/src/config.js`, `server/src/index.js`, `server/src/app.js` | Env parsing, key alias warning, service wiring, `weatherEnabled` flags |
| `server/src/validation.js` | `weatherSearchQuerySchema`, `weatherLocationSchema` |
| `schema.sql` | `weather_daily_history` table and index |
| `web/src/pages/WeatherPage.jsx` | Page states, location chip/change, refresh, error handling |
| `web/src/components/WeatherDashboard.jsx` | All dashboard sections |
| `web/src/components/WeatherChart.jsx` | `TempRainChart` inline SVG chart (forecast + history tones) |
| `web/src/components/WeatherIcon.jsx` | Maps condition type/daytime to local lucide icons |
| `web/src/components/WeatherNote.jsx` | AI/rules field note panel |
| `web/src/components/WeatherLocationPicker.jsx` | `LocationSearch` and `LocationPickerModal` |
| `web/src/components/WeatherPeek.jsx` | Overview weather card |
| `web/src/lib/weather.js` | Formatting helpers (temperature, rain, wind, UV level, local farm time, moon phase, relative time) and `conditionLabel()` / translated label maps using `intlLocale()` |
| `web/src/i18n/hi/weather.js`, `web/src/i18n/hi/common.js` | Hindi Weather page, dashboard, picker, advisories, field note labels and weather vocabulary |
| `web/src/styles/pages.css` | `.wx-*`, `.wx-peek*`, `.wx-chart*` styles + responsive + print rules |
| `server/test/weather.test.js` | Unit + API tests for normalisation, advisories, weather service/caching, field-note rules, routes, daily log and error mapping |
| `server/test/config.test.js` | Weather env parsing tests: canonical key, legacy alias and timeout |

## How to use it

- Browser: **Weather** in the sidebar → choose your farm location → dashboard loads (first load takes a few seconds on a cold cache) → **Refresh** to force fresh data → **Change** to switch location → **Rewrite note** for a new AI field note.
- API (cookie session + CSRF token required for PUT/POST):
  ```bash
  curl -b cookies.txt "http://127.0.0.1:4000/api/weather"
  curl -b cookies.txt "http://127.0.0.1:4000/api/weather?fresh=1"
  curl -b cookies.txt "http://127.0.0.1:4000/api/weather/search?q=Nashik"
  curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -H "Content-Type: application/json" \
    -X PUT -d '{"name":"Nashik, Maharashtra, India","latitude":19.9975,"longitude":73.7898,"timezone":"Asia/Kolkata"}' \
    "http://127.0.0.1:4000/api/weather/location"
  curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -X POST "http://127.0.0.1:4000/api/weather/explanation"
  ```

## Errors and edge cases

| Situation | Result |
|---|---|
| Not signed in | 401 `UNAUTHENTICATED`; SPA redirects to `/login` |
| No Google Weather key | `GET /api/weather` → 200 `{ configured: false }`; other weather endpoints → 503 `WEATHER_NOT_CONFIGURED`; Weather page shows setup steps; the Overview weather card shows a short setup prompt linking to `/weather` |
| No saved location | `GET /api/weather` → 200 `{ configured: true, location: null, suggestedQuery }`; `POST /api/weather/explanation` → 409 `WEATHER_LOCATION_REQUIRED` |
| Key rejected by Google (401/403) | 503 `WEATHER_KEY_INVALID`; UI hint to check `GOOGLE_WEATHER_API_KEY` on the server |
| Google quota/busy (429) | 503 `WEATHER_BUSY`; UI hint to try again shortly |
| Network/timeout/5xx after one retry | 503 `WEATHER_UNAVAILABLE`; UI hint to retry |
| Official alerts unsupported at location (404) | `alertsStatus: "unsupported"`, no alerts, dashboard loads normally |
| Alerts feed fails otherwise | `alertsStatus: "unavailable"`, dashboard loads; alerts section shows an availability note |
| History feed fails | Dashboard loads with empty history; history card shows an unavailable note |
| Daily log DB failure | Logged as a warning; weather response still 200 with `dailyLog: []` |
| AI provider missing or fails | Field note returns 200 with `source: "rules"` and `fallbackReason`; UI shows the agronomy-guide badge |
| Weather search shorter than 2 chars / bad characters | 400 `VALIDATION_ERROR` (`fields.q`) |
| Geocoder unreachable | 503 `WEATHER_SEARCH_UNAVAILABLE` |
| Refresh fails while data is shown | Old data stays visible with an inline error alert |
| User changes location | New `locationKey`; history/daily log and hero update to the new place; old rows are kept under the previous key |
| Rate limit exceeded | 429 `RATE_LIMITED` |

## Limits

- No minute-by-minute nowcast, rain radar or lightning map; the 24-hour hourly view and a 6-hour spray window are used instead.
- Google's hourly history is only the past 24 hours. Longer local history is the daily log, one row per day the user opens the weather page (latest 14 shown, older rows remain in the database).
- Official public alerts depend on Google's coverage for the country; many places return 404 and are handled quietly.
- Weather caches are in-memory per Node process and reset on restart.
- The Overview card and Weather page each trigger the daily log upsert when loaded; repeated loads the same day update the same row.
- Official Google alert text is shown as received (usually English) even in Hindi UI; geocoder place names and wind compass abbreviations stay in Latin script by design.
