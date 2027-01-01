# Changelog

Newest first.

## 2027-01-01 — README visual architecture diagrams

`README.md` now carries an `## Architecture` section between **Tech stack** and **Documentation map**, with seven captioned Mermaid diagrams for the system context, request and security pipeline, soil → crop → fertilizer → report/voice flow, plant disease flow, Mandi Bhav refresh and saved-day archive, PostgreSQL data model and build/deploy/runtime pipeline. `docs/ARCHITECTURE.md` links to it for a quick visual overview.

### Added

- **README diagrams:** seven `mermaid` fenced blocks (`flowchart`/`sequenceDiagram`) using `classDef`/`style` boxes in the app's parchment, forest, slate, terracotta and amber palette; GitHub renders them natively, so there are no new binary assets, CDN calls or build dependencies.
- **Cross-links:** `docs/ARCHITECTURE.md` Overview links to [`README.md#architecture`](README.md#architecture); the new `README.md` section links to `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/features/mandi-bhav.md` and `docs/features/deployment.md` for details.

### Verified

- Extracted all seven Mermaid blocks from `README.md` and rendered them with local Mermaid 11.12.2: 7/7 rendered with no errors (natural widths 760–1042 px, readable at GitHub's README width; key diagrams also previewed in dark theme). `git diff --check` is clean.
- Docs-only change: no app code, config or dependencies changed; automated tests were not rerun and no Vercel redeploy is needed (production still serves app commit `7dea97a`).

## 2027-01-01 — Mandi Bhav moved to data.gov.in (25 anaaj, saved-day calendar)

Mandi Bhav now reads the **data.gov.in** "Current Daily Price of Various Commodities from Various Markets (Mandi)" resource (`9ef84268-d588-465a-a308-a864a43d0070`, Agmarknet / Ministry of Agriculture and Farmers Welfare) keyed by `DATA_GOV_API_KEY` instead of CEDA, expands the catalog to all 25 anaaj present in that feed, and rewrites the date calendar around saved daily snapshots. This supersedes the CEDA-based date-calendar entry below. Details: [`docs/features/mandi-bhav.md`](docs/features/mandi-bhav.md).

### Added

- **data.gov.in source:** `DATA_GOV_API_KEY` (server-side only, sent as the `api-key` query parameter, redacted from errors/logs), `DATA_GOV_BASE_URL` (default the resource URL), `DATA_GOV_TIMEOUT_MS` (2000–180000, default 30000), `MANDI_ARCHIVE_TTL_DAYS` (1–366, default 30). `CEDA_API_KEY` remains only as a legacy fallback (warns `mandi.legacy_key_alias` when used).
- **25-item catalog:** every anaaj-type commodity in the data.gov.in feed — 10 cereals & millets (added `kodo`, `kutki`), 9 pulses (added `matar`, `lobia`, `sem`, `guar`) and 6 oilseeds (added `castor`). New local WebP photos and credits under `web/public/grains/` (now 25 photos, ~1.37 MB); non-anaaj commodities (vegetables, fruits, spices, oils) are excluded.
- **Refresh model:** one single-flight full-feed refresh per TTL (`PAGE_LIMIT=1000`, `PAGE_CONCURRENCY=3`, `MAX_PAGES=40`, `MAX_RECORDS=40000`), aggregated per state and All India into daily snapshots; `state=0`..`36` and strict `date` query validation unchanged, but there is no hourly quota counter. HTTP 429 honours `Retry-After` (capped at 3600 s, default 5 min); failed refreshes cool down 60 s.
- **Saved-day archive and calendar:** cache keys are `dgov:<ns>:meta` (TTL `MANDI_CACHE_TTL_MINUTES`, default 360) and `dgov:<ns>:day:<YYYY-MM-DD>` (one snapshot per feed day, kept `max(cache TTL, MANDI_ARCHIVE_TTL_DAYS)` = 30 days by default; existing `mandi_price_cache` table, no migration). `availableDates` lists fresh saved days; the calendar enables only the latest feed day and days that were actually saved. Response adds `availableDates` and `provider: "data-gov-in"`; `source.name` is `"data.gov.in"`, `source.priceNote` credits the Ministry of Agriculture and Farmers Welfare (Agmarknet).
- **Date semantics:** data.gov.in publishes only the current day's prices (live feed: 8,388 records, 171 commodities, 22 states, all dated 01/01/2027, fetched as 9 pages of 1,000). Past dates are served only from stored day snapshots; an unsaved past date returns 404 `MANDI_DATE_NOT_ARCHIVED` (exposed explanation), a date after the feed anchor returns 400 `MANDI_DATE_AFTER_FEED`. A saved past day is served immediately with no live refresh wait.
- **Tests/docs:** `server/test/mandi.test.js` rewritten (**35 tests in 6 suites**: catalog/matchers, records/snapshots, configuration, service/cache/archive, unconfigured routes, configured routes); `server/test/helpers.js` blanks both env keys so tests never call data.gov.in; `docs/features/mandi-bhav.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md`, `docs/SECURITY.md`, `docs/features/deployment.md`, `docs/features/i18n.md`, `README.md` and `.env.example` updated.

### Changed

- **Removed:** CEDA price/arrival machinery (`mandiDistricts.js`, `getDistrictOverview`, commodity ids, `arrival` quantities — now always `arrival: null`, and per-item `qty:`/`hprice:` cache rows). The frontend drops arrival lines, adds saved-day calendar gating/hint, updated data.gov.in wording and Hindi copy (1,340 i18n keys, 909 literal `t()` calls across 47 files). `npm run build`: 2,318 modules, `index-BcYGdVCQ.js` 698.71 kB, `index-DqLOiVWS.css` 145.58 kB.
- **API contract:** `items[]` no longer contains `commodityId`; `price` is the modal/min/max across mandis in the selected state (or All India) for the newest `arrival_date` in the snapshot, whole-grain forms preferred over split/dal; response adds `availableDates`. Notices, 503 messages and 404/400 date errors name data.gov.in / `DATA_GOV_API_KEY`, never the key or upstream URL.

### Verified

- `npm run lint` clean; `node web/scripts/check-i18n.mjs` OK; `npm run build` succeeded (pre-existing >500 kB chunk warning only); `npm run test:py` 28 passed; `npm audit --omit=dev` 0 vulnerabilities; `npm test` full run **172 tests, 171 pass, 1 fail** (27 suites; `mandi.test.js` 35/35). The single failure was a transient remote Supabase timeout in `plantDisease.test.js` ("Plant Disease API - limits"); standalone re-runs passed (`plantDisease.test.js` 11/11, `mandi.test.js` 35/35).
- Local live check with the real `DATA_GOV_API_KEY` (temporary user removed): **57/57 checks passed** — latest All India 200 (~5 s) with 25 priced items, anchor `2027-01-01`, `availableDates: ["2027-01-01"]`; states 3/9/27/33; dated anchor; unsaved past date 404 `MANDI_DATE_NOT_ARCHIVED`; future date 400 `MANDI_DATE_AFTER_FEED`; invalid/duplicate/extra query params 400; unauthenticated 401; `no-store`; strict CSP; no key, `api-key=` or upstream host in responses, page HTML, bundle or logs.
- Production-build browser check against a fixture API (1440/768/360 px + Hindi): **65/65 checks passed**, zero console errors — 25 cards/photos, saved-days gating, saved-day loading, dated partial/empty boards, 404 recovery, calendar keyboard/focus, no overflow.
- Production redeploy on Vercel (2027-01-01): `DATA_GOV_API_KEY` stored as a Production Secret and legacy `CEDA_API_KEY` removed; fresh production deploy ready in 195.9 s. Production smoke **65/65 checks passed** (temporary user removed): latest All India 200 in 575 ms from the shared snapshot (25 priced items, anchor/`dataAsOf` `2027-01-01`, `availableDates: ["2027-01-01"]`), states 3/9/27/33 → 1/11/18/3 priced, dated anchor, 404 `MANDI_DATE_NOT_ARCHIVED`, 400 `MANDI_DATE_AFTER_FEED`, validation 400s, strict CSP, and no key/`api-key=`/upstream host in responses, HTML, bundle or Vercel runtime logs.

### Not yet verified / caveats

- Only the current feed day (01/01/2027) was available during verification; the multi-day archive accumulates from saved daily snapshots (no historical backfill). data.gov.in provides no arrival quantities and covers 22 states in the live feed, so many states show calm "No trade reported" cards.
- Forced live data.gov.in 429/5xx/timeout and the browser UI against the live production API were not tested; the production API was checked by the smoke script (65/65), while the browser pass used a local fixture API. Details in [`docs/features/deployment.md`](docs/features/deployment.md).

## 2027-01-01 — Mandi Bhav date calendar (CEDA Agmarknet; superseded by the data.gov.in migration above)

Customers can now pick a specific calendar day on Mandi Bhav instead of only seeing the latest snapshot. Details: [`docs/features/mandi-bhav.md`](docs/features/mandi-bhav.md).

### Added

- **Date picker on Mandi Bhav:** a compact calendar popover beside the state selector (`.mandi-date__trigger` / `#mandi-calendar`, `role="dialog"`). Month navigation is clamped to Jan 2000…the feed anchor month; days after the feed's latest date and days before 2000-01-01 are disabled; the feed anchor day is marked "latest"; Arrow keys move between days, Escape and outside clicks close, selection returns focus to the trigger; footer shows "Latest feed date: …" and **Show latest available**. Works at 360/768/1440 px with full Hindi copy.
- **Dated API:** `GET /api/mandi/overview?state=<id>&date=YYYY-MM-DD` returns that day's CEDA Agmarknet modal rates and arrivals (blank/absent `date` stays the latest board). Response adds `selectedDate` (date or `null`) and `feedAnchorDate`; notices cover fetching a day, quota exhausted with a saved day, partial days, key rejection/outage and empty days (`dataAsOf: null`, 18 calm empty cards).
- **Dated cache:** reuses `mandi_price_cache` (no migration) with keys `hprice:<ns>:<state>:<date>:<item>` and `hqty:<ns>:<state>:<date>:<item>`, fixed 7-day TTL; date fetches use exact single-day CEDA windows (`from_date = to_date = date`), share the anchor probe and one single-flight job per state+date (`refresh:<ns>:<state>:<date>`), honour the 40/hour quota and the 20-call arrival reserve, and store empty days for 7 days so revisits cost zero calls.
- **Validation:** `MANDI_MIN_DATE = '2000-01-01'`; malformed/impossible/pre-2000 dates return 400 `VALIDATION_ERROR` with `fields.date = 'Choose a valid date.'`; dates after the feed anchor return 400 `MANDI_DATE_AFTER_FEED` (`fields.date` names the cutoff); unknown keys/duplicate params rejected before any CEDA call.
- **Tests:** 10 new tests in `server/test/mandi.test.js` (34 tests in 6 suites): exact-day summary helpers, 7 dated service cases (exact-day windows/cache/zero-call revisit, arrival reserve + later top-up, after-feed and invalid dates, empty day, single-flight, stale day notices), 2 dated route cases.

### Changed

- **Frontend:** `web/src/pages/MandiPage.jsx` keeps the chosen date when the state changes, appends `&date=…` to the overview request, keeps the 3 s polling/refreshing flow unchanged, and shows dated copy on the board header, price cards, empty cards and per-line basket values (computed from the displayed day's price). New helpers in `web/src/lib/mandi.js`; calendar styles in `web/src/styles/mandi.css`; Hindi strings in `web/src/i18n/hi/mandi.js` and dated notice/error patterns in `web/src/i18n/server.js` (1,318 keys, 906 literal `t()` calls).
- **Docs:** `docs/features/mandi-bhav.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md` (FR-28/FR-36, verification), `README.md`.

### Verified

- `npm run lint` clean; `node web/scripts/check-i18n.mjs` OK (1,318 keys, 906 calls); `npm run build` succeeded (pre-existing >500 kB chunk warning only; `index-CZ80m2wy.js` 680.83 kB, `index-CXR0ipND.css` 142.13 kB).
- Full `npm test`: **171 tests, 171 pass, 0 fail** (27 suites; Mandi 34/34). `npm run test:py`: **28 passed**. `npm audit --omit=dev`: 0 vulnerabilities.
- Browser check of the built SPA against a temporary fixture API (headless Chrome CDP, 1440×900 / 768×900 / 360×800, no live CEDA/DB calls): **51/51 checks passed**, zero console errors/exceptions — open/close, keyboard/Escape/outside click, focus return, disabled days after the feed anchor, month navigation, dated and empty-day boards, state change keeping the date, "Show latest available" reset, EN↔हिं toggle, no horizontal overflow at any width, screenshots reviewed.

### Not yet verified / caveats

- A live dated fetch against the real CEDA quota was not run in this pass (dated service/route behaviour is covered by tests with fake CEDA and the real DB; the shared 40/hour live quota can be exhausted).
- The calendar only allows dates on or before the latest feed anchor (30 Oct 2025 on the live feed); dates after it are disabled in the UI and rejected by the API.
- Each new calendar day can cost up to 18 CEDA calls (cached 7 days afterwards); opening many new days in one hour may exhaust the shared quota and show a calm saved-day/no-quota state.

## 2026-12-31 — Security audit remediation (F-01..F-11)

Full defect matrix, controls and residual risks: [`docs/SECURITY.md`](docs/SECURITY.md).

### Added

- **Account controls (F-01, F-06):** `POST /api/me/password` (verifies current password, registration password policy, rotates CSRF, signs out other sessions), `POST /api/me/link-google` (authenticated, same email, unused Google subject), `DELETE /api/me/link-google` (requires a password; 409 `LAST_SIGN_IN_METHOD`), `GET /api/me/export` (JSON attachment, `no-store`), `DELETE /api/me` (typed `DELETE` + password; cascades analyses/scans/weather/sessions/usage counters and cache files). Settings now has **Sign-in & security** and **Data & privacy** cards; public bilingual **`/privacy`** notice linked from footer, login and Settings; `web/src/lib/accountErrors.js` + `web/src/i18n/hi/security.js`.
- **Persistent abuse/cost controls (F-07):** `usage_counters` table in `schema.sql`, `services/usage.js`, middleware `budget.js` (daily per-user/global budgets for AI, voice, weather, Mandi; login-failure throttle) and `concurrency.js` (CPU-heavy jobs; 503 `SERVER_BUSY` + `Retry-After`). Env: `*_USER_DAILY_LIMIT`, `*_GLOBAL_DAILY_LIMIT`, `EXPENSIVE_CONCURRENCY`, `SESSION_IDLE_DAYS`, `SESSION_ABSOLUTE_DAYS`, `LOGIN_FAILURE_LIMIT`, `LOGIN_FAILURE_WINDOW_MINUTES`, `ML_TORCH_THREADS`.
- **DB hardening (F-04, F-08):** `DATABASE_CA_CERT` required in production for remote databases, `sslmode=disable/allow/prefer` rejected; `ADMIN_DATABASE_URL` for `npm run db:setup`; least-privilege `cropveda_app` role (DML on the seven app tables only, no DDL/`BYPASSRLS`, statement timeout) used by local `.env` and Vercel production. Role SQL in `docs/DATABASE.md`.
- **Model/image/report hardening (F-09, F-10):** `models/checksums.sha256` + `backend/inference/model_integrity.py` verify SHA-256, manifest membership and path containment before load; all `.pth` loads use `weights_only=True`; `backend/inference/image_safety.py` sets a 25M pixel cap, disables `ImageMath.eval`/`lambda_eval`/`unsafe_eval`, and all loaders + sidecar use `load_rgb_image`; `report_generator.py` escapes dynamic `Paragraph` text and strips control chars; sidecar `/health` returns `{ok:true}` + `no-store`.
- **Tests/CI (F-11):** `server/test/security.test.js`, `tests/test_security_hardening.py`, new `config.test.js` TLS cases, `.github/workflows/security.yml` (lint, i18n, build, npm audit, pytest), `docs/SECURITY.md`.

### Changed

- **CSRF (F-02):** signed-in requests must use the session-bound `X-CSRF-Token`; signed-out visitors receive a stateless HMAC token (`v1.<exp>.<nonce>.<sig>`, 2 h, keyed by `SESSION_SECRET`) from `/api/auth/session` with no session row or cookie. Account/session/API limiters added.
- **Google sign-in (F-01):** unauthenticated Google sign-in never auto-links a password account — returns 409 `GOOGLE_LINK_REQUIRED`; link only from Settings. `publicUser` adds `googleLinked`/`hasPassword`.
- **Sessions (F-03):** absolute 30-day lifetime in addition to the 7-day rolling idle window.
- **Public surface (F-05):** `/api/health` returns only `{ ok }` (200/503, `no-store`); `/api/meta` no longer exposes `aiProvider`.
- **Logging:** request logs keep only pathname (query strings dropped); `/api/health` excluded from request logs.
- **Supply chain:** base images pinned by digest; CPU `torch==2.13.0+cpu`/`torchvision==0.28.0+cpu` installed from the PyTorch CPU index only; all other Python deps exact-pinned; `.env.example` no longer copied into the runtime image; `.dockerignore` excludes `.github`.
- **Mandi Bhav:** fixed the `dprice`/`dpricePrefix` cache-key bug that failed the Mandi suites (`server/src/services/mandi.js`).
- **Docs:** README, `.env.example`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md`, `docs/features/deployment.md` updated; stale README claim about a plaintext Kaggle token in `plant-disease/plant_disease.ipynb` corrected (it contained only an empty placeholder).

### Fixed

- Live i18n coverage for all new Settings/privacy/error strings (1,300 keys, 889 literal `t()` calls across 47 files).
- F-06 API error-code mapping in `LoginPage`/`SettingsPage`; Settings no longer shows raw server codes.

### Verified

- `npm run lint` clean; `npm run build` succeeded (`web/dist/assets/index-BvwTF7xT.js` 684.03 kB, pre-existing chunk-size warning only); `node web/scripts/check-i18n.mjs` OK.
- Full `npm test` through the `cropveda_app` pooler role: **161 tests, 161 pass, 0 fail**; `pytest`: **28 passed**; `npm audit --omit=dev`: 0 vulnerabilities.
- Least-privilege DB role verified: direct and pooler logins work, `CREATE TABLE` probe denied, `rolsuper`/`rolbypassrls` false; `npm run db:setup` succeeds via `ADMIN_DATABASE_URL` and lists all seven tables.
- Vercel deployment `dpl_C1M2Fn21yN9Tope8DeTJBhPJwfRK` ready and aliased to `https://cropveda-ai.vercel.app`; live smoke **14/14 checks passed** (minimal health, strict CSP/HSTS, `/privacy`, no `aiProvider`, stateless anon CSRF + no cookie, CSRF enforcement, register/login/password change/export/Google link guard/unlink, soil analysis 2.3 s, plant disease scan 4.3 s, account deletion, relogin 401). Details in `docs/features/deployment.md` §7 and `docs/REQUIREMENTS.md` §9.
- Follow-up live integration testing (2027-01-01): full-feature API smoke **18/18 passed** on production (register, soil, crop, fertilizer, bilingual AI explanation, PDF, Hindi voice, weather overview + AI field note, Mandi Bhav, plant disease scan + photo, export, account deletion + relogin 401, cross-origin POST 403, stateless anonymous CSRF); production browser check via in-app Chromium covered `/privacy`, UI signup, Settings cards, EN↔हिं toggle (title/`htmlLang`/persistence) and UI account deletion to `/login` with no console errors. Temporary QA users deleted.
- Not verified live / external: Google Sign-In button on Vercel still returns Google 403 until `https://cropveda-ai.vercel.app` is added to the OAuth client's Authorized JavaScript origins; Pillow CVE-2026-137940 has no fixed release (mitigated in code: pixel cap + ImageMath disabled); actual browser camera capture on Vercel HTTPS not exercised in this pass; daily budget 429 / concurrency 503 not forced on production (covered by Node tests); GitHub Actions security workflow on `main` passed its first run (run 53088946114, 1m29s).

## 2026-12-31 — Vercel deployment (Container Runtime) and production verification

### Added

- **Vercel Container Runtime deployment**: the whole app now runs at **<https://cropveda-ai.vercel.app>** (project `cropveda-ai`, region `dub1`) as a single container built from the new root [`Dockerfile`](Dockerfile) — multi-stage: Node 22 builds the React SPA, a production-only `node_modules` stage, then a `python:3.13-slim-bookworm` runtime with Node 22 binary, a pinned CPU-only `/opt/venv` from [`ml_service/requirements.txt`](ml_service/requirements.txt), the retained models and `server/`, `backend/`, `ml_service/`, `web/dist`; non-root user `cropveda`, `PORT=80`, healthcheck-free. The Node server auto-starts the Python ML sidecar inside the same container (sharing `/tmp/cropveda-cache` via `SOIL_CACHE_DIR`) with no code-path changes to the ML bridge.
- [`vercel.json`](vercel.json) (`framework: "container"`, `regions: ["dub1"]`), [`.dockerignore`](.dockerignore) (keeps `.env`, `node_modules`, `web/dist`, `runtime`, `last_checkpoint.pth`, tests and docs out of the image), `ml_service/requirements.txt` (pinned CPU torch 2.9.1+cpu, Flask, scikit-learn, xgboost, shap, timm, reportlab, gTTS/Sarvam helpers, etc.), and `docs/features/deployment.md` (how it works, env var names, pooler URL rule, limits, verification table).
- Production env vars (Vercel project, sensitive, production only): `APP_ORIGIN`, `CEDA_API_KEY`, `COOKIE_SECURE`, `DATABASE_URL`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_WEATHER_API_KEY`, `GROQ_API_KEY`, `ML_INTERNAL_TOKEN`, `ML_SERVICE_AUTOSTART`, `ML_SERVICE_URL`, `NODE_ENV`, `SARVAM_API_KEY`, `SESSION_SECRET`, `SOIL_CACHE_DIR`, `TRUST_PROXY`, `UPLOAD_MAX_BYTES=4400000`.

### Changed

- `server/src/index.js`: if the ML sidecar cannot start or is unhealthy, the server logs `ML sidecar unavailable; continuing without ML services` and keeps serving (health reports `mlService:false`, ML routes return 503) instead of exiting the process. `SIGTERM` shutdown still stops the child sidecar for container scale-down.
- `.gitignore`: adds `.vercel/` (local Vercel CLI link metadata).

### Fixed

- **Container crash loop `FUNCTION_INVOCATION_FAILED`**: caused by `DATABASE_URL` carrying `?sslmode=require`; newer `pg`/`pg-connection-string` treats `require` as `verify-full` and TLS failed with `self-signed certificate in certificate chain` during the startup DB check. Production now uses the Supabase transaction pooler URL (`aws-1-eu-west-1.pooler.supabase.com:6543`, user `postgres.<ref>`) **without** query parameters, so `db.js`'s `sslConfigFor()` selects `{ rejectUnauthorized: false }`.
- Production env had `ML_SERVICE_AUTOSTART=false`; set to `true` so the sidecar starts with the container.

### Verified

- Vercel deployment `dpl_E3GriGRVEoKZaRn4VF4kvLygzZ3Z` ready in 215 s (container build), runtime `container`, memory 2048 MB, timeout 300 s, aliases `cropveda-ai.vercel.app` and `cropveda-ai-navneet-17db.vercel.app`.
- Live smoke on `https://cropveda-ai.vercel.app`: `/api/health` → `{"ok":true,"database":true,"mlService":true}`; `/`, `/login`, `/signup`, `/fertilizer` → 200 app HTML (no Vercel SSO page) with CSP/HSTS; hashed assets immutable-cached; `/api/meta`, `/api/auth/session` OK (config `maxUploadBytes: 4400000`).
- Live E2E on Vercel: register (201, `Secure; HttpOnly; SameSite=Lax` cookie) → soil upload 3.7 s → crop 2.6 s → fertilizer 2.9 s → bilingual AI explanation 1.8 s → PDF report 0.5 s (`%PDF-`, 66 KB) → Hindi voice WAV 7.3 s → plant-disease scan 11.2 s first call (lazy model load) → photo fetch → updates/deletes → logout; weather overview (Nashik, `fresh=1`) 1.1 s with 10 daily rows; Mandi overview 2.2 s from PostgreSQL/CEDA cache. First request after deploy cold start took ~16 s for the sidecar.
- Local Docker image (`cropveda-ai:local`, port 8080) passed the same full E2E flow including plant scan, voice and PDF; `/api/health` healthy.
- After changes: `npm run lint` clean, `npm run build` succeeds (pre-existing chunk-size warning only), `node web/scripts/check-i18n.mjs` OK (1,227 keys, 828 calls, 45 files), focused non-DB Node tests 100/100 pass. Temporary QA accounts (`qa.*@example.com`) used for verification were deleted from PostgreSQL; no secrets were committed.
- Not verified / manual: Google Sign-In live on the Vercel origin still returns 403 until `https://cropveda-ai.vercel.app` is added to the Google Cloud OAuth client's Authorized JavaScript origins; Vercel build takes several minutes per deploy; sidecar-open restart after 5 min idle adds ~15–20 s and clears `/tmp` artifacts.

## 2026-12-31 — App-wide Hindi/English i18n, bilingual AI notes and CropVeda AI brand

### Added

- **In-house React i18n** (`web/src/i18n/`): `I18nProvider` + `useI18n()` (`t`, `localize`, `locale`, `setLocale`, `toggleLocale`, `adoptPreference`) and a locale store shared with helper modules. English source strings are the keys, `{param}` placeholders are interpolated, missing Hindi keys fall back to English. No dependency, no CDN, no inline script, strict CSP unchanged.
- **EN / हिं toggle** (`LanguageToggle`) on the landing page nav, Login/Signup top bar, app shell (sidebar, mobile bar, mobile drawer) and Settings "App display language" card. Choice persists in `localStorage` (`cropveda.locale`); first visit follows `navigator.languages`; a profile `preferredLanguage` of Hindi/English is adopted only when no explicit choice is stored. Updates `<html lang>` and the document title. The separate 11-language **Voice and report language** setting is unchanged and still powers voice summaries/PDF reports.
- **Hindi dictionaries** under `web/src/i18n/hi/` (`common`, `shell`, `public`, `overview`, `fertilizer`, `plant`, `weather`, `mandi`, `records`; 1,227 keys) covering every page, shared component, dynamic vocabulary (crops, soils, fertilizer classes, health parameters/statuses, 76 plant conditions, medicine types, weather labels/advisories, Mandi items/local names/categories/37 states/notices) and server validation/auth messages via `web/src/i18n/server.js` exact-match + regex rules.
- **Bilingual AI explanations** (`server/src/services/aiHindi.js`, `ai.js`, `config.js`): every prompt now asks for a validated `translations.hi` block (`title`, `summary`, `sections[]`, `actions[]`, plant guide `medicines[]` with purpose/how-to-use/safety) in the same provider call; all rules fallbacks emit `translations.hi`; malformed Hindi output triggers the existing corrective retry/failover; `LLM_TIMEOUT_MS` default raised to 25000 ms (`.env.example` updated).
- **"Read in both languages" button** (`web/src/components/ExplainContent.jsx`, `ExplanationPanel.jsx`, `WeatherNote.jsx`, `web/src/lib/explanations.js`): every AI output surface (soil, crop, fertilizer, weather field note, plant AI crop care guide) can show the active language first and the other language below with `HINDI`/`ENGLISH` chips and the other title. Persists in `cropveda.explainBoth`; `aria-pressed`; disabled when a note has no Hindi block. Legacy notes without `translations.hi` keep rendering in English with a notice to tap **Rewrite note** / **Regenerate guide**.
- **Hindi server data**: weather advisories carry `titleHi`/`detailHi`/`actionHi`/`windowHi` (`weatherNormalize.js`) and the Weather page uses them in Hindi; official Google alert text is shown unchanged; weather condition labels, moon phases, compass labels, relative times and chart titles are localised in `web/src/lib/weather.js` (Hindi hours displayed 24-hour). Dates/numbers use `Intl` with `en-IN` / `hi-IN`.
- **Checker**: `web/scripts/check-i18n.mjs` scans literal `t('...')` calls and validates keys/duplicates (`node web/scripts/check-i18n.mjs`).
- **Docs**: new `docs/features/i18n.md`; `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/REQUIREMENTS.md` (FR-31..FR-34, NFR-11), `docs/features/explainability.md`, `weather.md`, `plant-disease.md` updated.

### Changed

- **Product rename to CropVeda AI** across 49 files: UI copy, titles, meta description, pre-React splash, login/signup, sidebar, landing, docs, package name (`cropveda-ai`), rules provider label (`CropVeda AI agronomy rules`), prompts, voice summary prefix, PDF report text and filename (`cropveda-report-*.pdf`), session cookie (`cropveda.sid`), browser keys (`cropveda.locale`, `cropveda.explainBoth`, `cropveda.mandiBasket.v1`) and test emails (`@cropveda.test`). No legacy product-name string remains in source, copy or docs.
- Shared components (`UploadPanel`, `ExplanationPanel`, `ConfirmAction`, `LoaderCard`, `ErrorCard`, `FormFields`, `HealthGauge`, `StepRail`, `Artifacts`, `AppShell`, `PageStates`) translate raw English props/options while keeping canonical values sent to the API unchanged.
- `SERVER` weather/plant/Mandi data stay canonical English; display translations live in the browser. `FEATURE_LABELS` in `web/src/lib/constants.js` now maps SHAP display names as well as camelCase keys to translated labels.
- Bundled plant disease guide content (`plantDiseaseKnowledge.js`) stays English; headings are translated and a Hindi notice explains the bundled guide is English while the AI crop care guide below is bilingual.
- `web/src/styles/pages.css`: long account emails wrap in the profile cards (`min-width: 0` + `overflow-wrap: anywhere`), fixing a 360 px horizontal overflow on Overview/Settings.

### Verified

- `node web/scripts/check-i18n.mjs`: 1,227 keys, 828 literal `t()` calls across 45 files. `npm run lint` clean; `npm run build` succeeds.
- Browser pass in Hindi at 360/768/1440 px (in-app browser + off-screen iframes): landing, Login, Signup, Overview, Soil, Crop, Fertilizer (Hindi verdict, 6 SHAP labels, 7 parameter cards, deficiency notices, AI note + English block + regenerate), Plant Disease (scan, bundled-guide notice, AI crop care guide with medicine cards, bilingual toggle, EN switch), Weather, Mandi Bhav, History, Settings and 404 — no console/CSP errors, no page horizontal overflow; only the intended horizontal forecast strip scrolls. The long-email 360 px overflow found on Overview/Settings was fixed and re-checked.
- Server suite: `node --test --test-concurrency=1` — see `docs/REQUIREMENTS.md` section 9 / README for the latest tally; focused non-DB tests (weather, plantDisease, plantKnowledge, ai, config, soilHealth, mlClient, artifactCache) 100/100 pass after the bilingual changes.
- Known blockers unchanged: Google Sign-In live button returns 403 until `http://127.0.0.1:4000`, `http://localhost:4000`, `http://localhost:5173`, `http://127.0.0.1:5173` are added as authorised JavaScript origins in Google Cloud; district-wise Mandi work remains paused; live CEDA data newest 30 Oct 2025.

## 2026-12-31 — Reference-style public landing page

### Changed

- **Public `/` rebuilt after the supplied `cropveda_landing_page.html` reference** (`web/src/pages/LandingPage.jsx`, `web/src/styles/landing.css`): sticky blurred nav, two-column hero with badge pill, Fraunces headline with true italic accent, rotating circular-text **Read the ground** stamp (fixed centre label) over a field-note card with a 4:3 inline SVG landscape, floating “Soil to season” pill and footer sprout badge, a seven-card bento feature grid (wide cards 01 and 04, chips on 01, whole-card action links), a three-step timeline with dashed connector, a dark forest rounded CTA card with `HorizonArt` and footer.
- Reference demo behaviours were replaced with real app routes and local assets: **Sign in** → `/login`, **Create account** / **Get started** → `/signup`, feature links → `/login` (history → `/signup`), section anchors to `#what-it-does` and `#how-it-works`. No Tailwind CDN, Google Fonts, Lucide CDN, inline handlers, fake auth modal or toast; strict CSP is unchanged.
- **Motion** (`landing.css`, `LandingPage.jsx`): CSS entrance for card/stamp/scene layers, rotating stamp ring, floating pill, pointer-driven SVG layer parallax on fine pointers, and `IntersectionObserver` scroll reveals with a drawing timeline connector that clean up after playing. All disabled under `prefers-reduced-motion`; print styles keep content visible.
- `web/src/main.jsx` now imports `@fontsource-variable/fraunces/full-italic.css` so the italic accent uses real italic glyphs (self-hosted).

### Fixed

- `.auth-brand .brand-name` / `.brand-tag` in `web/src/styles/shell.css` now override the sidebar’s cream brand colors, so the CropVeda AI lockup on `/login` and `/signup` is readable on the light card.
- 320 px horizontal overflow from the landing nav (brand + two actions wider than the 288 px wrap) fixed by hiding the nav **Sign in** link below 360 px; sign-in remains in the hero and footer.

### Verified

- `npm run lint` and `npm run build` pass (2299 modules). Headless Chrome CDP against the production build with a stubbed signed-out session: 1440×900, 768×1024, 360×800 and 320×700 — zero horizontal overflow, all reveals fired after progressive scroll, timeline drawn, fonts loaded, no console errors/exceptions; full-page and section screenshots reviewed.
- Pointer parallax set `--px`/`--py` and settled on leave; 11 Tab stops all showed visible focus rings (feature links outline the whole card); `prefers-reduced-motion: reduce` removed all hidden reveal content and animations; anchor nav landed `#what-it-does` below the sticky nav; `/login` brand rendered `rgb(23, 48, 31)` on the light card.
- Docs: `docs/features/public-home.md` rewritten; `docs/REQUIREMENTS.md` (FR-29 verification) and `docs/ARCHITECTURE.md` updated. Node tests were not re-run for this frontend-only change.

## 2026-12-31 — Branded loading screen

### Added

- **Pre-React splash** (`web/index.html`): the `#root` now holds a local, CSP-safe splash (logo mark, CropVeda AI brand lockup and three animated soil-strata bars) so the first paint is branded before React mounts. It uses inline CSS only, no inline script, no external assets and static bars under `prefers-reduced-motion`.
- **Full-page field-note loader** (`FullPageLoader` in `web/src/components/AppShell.jsx`, `web/src/styles/loader.css`): `/login` and `/signup` show “Checking your session…” with route-specific supporting copy, and protected routes show “Opening CropVeda AI…” while the session check runs. The layout pairs an editorial left column (Fraunces heading, detail and three looping soil-strata progress bands) with a tilted field-note card on the right: inline SVG soil profile with sprouts, roots and horizon lines, a moving scan beam, “Sample 01 · Soil profile” chip, spinner dial and `HorizonArt` base. Uses existing fonts, tokens and local assets only.
- **Accessibility and responsive states**: loader is a `role="status"` / `aria-live="polite"` region with decorative pieces hidden from assistive technology; desktop, tablet and mobile layouts; reduced-motion rules hide the scan beam and stop the strata and dial animations. The compact inline `FullPageLoader` fallback is kept.

### Changed

- `web/src/App.jsx` passes supporting copy for the two top-level loading states; `web/src/main.jsx` imports `loader.css`; legacy `.full-loader` rules were moved out of `web/src/styles/pages.css`.
- Docs: new `docs/features/loading-screen.md`; `docs/ARCHITECTURE.md`, `docs/REQUIREMENTS.md` (FR-30) and this changelog updated.

### Verified

- `npm run lint` and `npm run build` pass.
- Headless Chrome CDP against the production build with `/api/auth/session` delayed 20 s: `Checking your session` at 1440×900, 768×900 and 360×800; `Opening CropVeda AI` at `/soil`; zero horizontal overflow; `prefers-reduced-motion` hides the scan and stops the bar/spinner animations; pre-React splash captured with scripts disabled at 1440×900 and 360×800. Screenshots reviewed for desktop, tablet and mobile. Node tests were not re-run for this frontend-only change; paused Mandi district work still has known test failures.

## 2026-12-30 — Public CropVeda AI home page

### Added

- Signed-out visitors now see a public `/` landing page describing CropVeda AI and its soil, crop, fertilizer, leaf disease, weather, Mandi Bhav and history tools. The page has working **Sign in** and **Create account** actions, a short workflow overview and responsive layouts using the existing CropVeda AI tokens and fonts.
- `/signup` opens the existing login page in account-creation mode. Signed-in users still see the field-desk Overview at `/`.
- Removed the duplicated feature/stat panel from sign-in and registration. Both now use a focused account form with a clear path back to the landing page; the public home renders while the session check is in progress.

### Verified

- `npm run lint` and `npm run build` clean. Browser confirmed signed-out `/`, `/signup`, and the signup-to-sign-in tab navigation. A 360px/1440px screenshot comparison is not available in the connected browser.

## 2026-12-30 — Mandi Bhav (CEDA Agmarknet anaaj prices and sale basket)

### Added

- **Mandi Bhav feature** (`/mandi`, `GET /api/mandi/overview?state=`): a signed-in price board for 18 anaaj — 8 cereals & millets (`wheat`, `paddy`, `rice`, `maize`, `jowar`, `bajra`, `ragi`, `barley`), 5 pulses (`chana`, `tur`, `urad`, `moong`, `masur`) and 5 oilseeds (`groundnut`, `mustard`, `soybean`, `til`, `sunflower`) — with a state selector (0 All India default + 36 states/UTs), category tabs, search across English/local names, honest "Latest available rates" snapshot banner, calm empty/loading/error states, and an estimate-only sale basket.
- **Catalog and photos** (`server/src/services/mandiCatalog.js`, `web/public/grains/`): frozen categories, 37 states, 18 items with CEDA commodity ids, English + Hindi/local names, image path/alt/credit metadata; 18 self-hosted WebP grain photos (640×480, ~934 KB total) with attribution in `web/public/grains/CREDITS.md` and on the page.
- **Quota-safe CEDA service** (`server/src/services/mandi.js`): calls `POST {CEDA_BASE_URL}/prices` and `/quantities` (`Authorization: Bearer <CEDA_API_KEY>`, `{ commodity_id, state_id, from_date, to_date }`), parses the `{ output: { data } }` envelope, normalises modal/min/max ₹ per quintal and arrival tonnes. Discovers the feed's newest available date once via a shared All India wheat anchor probe (365-day windows, up to 6 steps) so every state queries a 30-day price window (7-day quantity window) ending at that date; bounded concurrency 6. One single-flight background refresh per state persists each item immediately and the request waits at most 1.5 s before returning the partial board (`refreshing: true`, SPA polls every 3 s). Tracks `ratelimit-*` headers (429 marks quota spent), persists `quota:<ns>` so restarts remember a spent hourly window, enforces the 40-call limit with an in-flight guard, keeps a 20-call reserve for arrival quantities, uses 60 s retry cooldown after incomplete refreshes, stops after 2 consecutive failures, remembers empty states (`empty:<ns>:<state>`) for 30 min, serves stale cached prices with a clear notice on 429/key rejection/outage, and falls back to an in-memory mirror if PostgreSQL hiccups. Overview DTO: `configured`, `state`, `source`, `dataAsOf`, `fetchedAt`, `stale`, `partial`, `refreshing`, `notice`, `categories`, `items[]` with `status` (`ok|empty|unavailable`), `price`, `arrival`, photo/credit fields. Curated 503s: `MANDI_NOT_CONFIGURED`, `MANDI_KEY_INVALID`, `MANDI_BUSY` (with retry minutes), `MANDI_UNAVAILABLE`.
- **Config** (`server/src/config.js`, `.env.example`): `CEDA_API_KEY` (optional; unconfigured when empty), `CEDA_BASE_URL`, `CEDA_TIMEOUT_MS` (2000–150000, default 90000), `MANDI_CACHE_TTL_MINUTES` (5–10080, default 360), `MANDI_CACHE_NAMESPACE` (default `v1`; tests use a scratch namespace).
- **Database** (`schema.sql`, `server/scripts/setupDb.js`, `server/src/index.js`): `mandi_price_cache (cache_key PK, payload JSONB, fetched_at, expires_at)` + expires index, keyed `anchor:<ns>`, `quota:<ns>`, `empty:<ns>:<state>`, `price:<ns>:<state>:<item>`, `qty:<ns>:<state>:<item>`. Shared public cache, no user data or secrets. `npm run db:setup` and the boot check now cover all six tables.
- **API route** (`server/src/routes/mandi.js`, `server/src/validation.js`, `server/src/app.js`): `/api/mandi` behind `requireAuth` + per-user `mandi` limiter (60 / 15 min); `Cache-Control: no-store`; strict `state` query schema (integer 0–36, default 0, unknown keys rejected); unconfigured mode returns 200 `{ configured: false, items: [] }`; service errors mapped to safe 503s with retry minutes. `mandiEnabled` booleans exposed in `/api/meta` and `/api/auth/session` `config`.
- **Frontend** (`web/src/pages/MandiPage.jsx`, `web/src/lib/mandi.js`, `web/src/styles/mandi.css`, `App.jsx`, `AppShell.jsx`, `OverviewPage.jsx`, `constants.js`): snapshot banner with data-as-of date, days-before-today wording and lag styling; notice strip with **Refresh**; 3-column card grid (photo, English + local name, category tag, modal rate per quintal, min–max, rate date, arrival tonnes when present, status pill); `Add to basket` / quintal stepper (typed input 1–10,000 with revert/clamp); sticky **Basket estimate** receipt on desktop (>1220 px) and fixed bottom bar + modal bottom sheet on ≤1220 px; `localStorage` key `cropveda.mandiBasket.v1` stores only `{ itemId: quintals }`; line and estimated totals computed from server modal rates in `en-IN` ₹; Clear basket; "No order is placed and no payment is taken" disclaimer; photo credits `<details>`; live announcements; setup/loading/empty/error states; Overview `mandi-peek` card and sidebar item.
- **Tests** (`server/test/mandi.test.js`): 24 tests across 5 suites (helpers 4, service/cache/quota/stale/persistence 14, unconfigured route 1, configured routes 3, route guards 2), all with a scratch namespace and fake CEDA fetch; `server/test/helpers.js` / `api.test.js` session config updated with `mandiEnabled`. Node suite total now **151 tests**.

### Changed

- `AppError` accepts an explicit `{ expose }` override and `errorPayload` shows a 5xx message only when exposed; all other 5xx messages remain the generic apology.
- `/api/meta` and `/api/auth/session` now include `mandiEnabled`; startup log adds `mandiConfigured`.
- Docs updated: new `docs/features/mandi-bhav.md`; `README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/REQUIREMENTS.md` (FR-25..FR-28, M9, NFRs, verification), `.env.example`.

### Fixed

- Desktop sticky basket collapsed to content height with the grid column, so it scrolled away: `.mandi-basket-col` now stretches the column (`align-self: stretch; min-width: 0`) and the receipt stays in view (verified top 24 px at scrollY 900).
- Mobile basket sheet keyboard handling: `closeSheet` is defined before the modal effect and used by the Escape handler; Tab now cycles through the sheet's focusable controls (verified with a 12-press Tab trap) and closing returns focus to the bottom bar button.
- Browser E2E Overview checks now await the four lazy grain photos before asserting, removing a false failure from image loading timing.

### Security

- `CEDA_API_KEY` is read and sent only by the Node server to the CEDA Agmarknet host; never returned in responses, logged or bundled. The browser only receives the boolean `mandiEnabled`; `/api/mandi/overview` requires a session, has its own per-user rate limit and strict `state` validation; grain photos are local so CSP stays `img-src 'self' data: blob:`. Curated Mandi 503 messages name env variables or wait minutes, never the key or upstream bodies; other 5xx stay hidden. Mandi tests use a scratch cache namespace and fake fetch, so they never spend live quota or touch live `v1` rows.
- No secrets were printed, logged or written to docs. Reminder: `plant-disease/plant_disease.ipynb` still has a plaintext Kaggle token — revoke/rotate it and remove it before sharing.

### Verified

- `npm run lint` clean (0 errors); `npm run build` succeeded (Vite 8, 2294 modules, `web/dist` served with `/grains/*`); `npm audit --omit=dev` 0 vulnerabilities; pytest **23 passed** (only pre-existing scikit-learn pickle warnings).
- All Node tests pass per-suite: **151 pass, 0 fail** — AI 25, API 29, artifact cache 10, config 8, Mandi 24, mlClient 3, plantDisease 11, plantKnowledge 4, soil health 8, weather 29.
- Server restarted on the new code (`mandiConfigured: true`, `/api/health` ok, `aiProvider: "groq"`). Live CEDA probes: All India wheat anchor `2025-10-30`; first refresh cached 13 priced items (wheat ₹2,525.59, paddy ₹2,260.80, rice ₹3,566.04, maize ₹1,898.35) and spent the 40/hour quota (persisted `quota:v1`, resetAt `16:00:09Z`). After the persisted quota reset, one background refresh fetched the 5 missing prices and 15 arrival quantities (quota remaining 20, resetAt `17:01:26Z`); PostgreSQL confirmed 18 fresh `price:v1:0:*` and 15 fresh `qty:v1:0:*` rows.
- Headless Chrome CDP at 1440×900 and 360×800 against the running server: **partial-board run 39/39 checks** (18 cards = 13 priced + 5 calm unavailable, snapshot "Latest available rates: 30 Oct 2025 · All India" with "426 days before today…", quota notice with 10-minute retry wording, 18/18 photos 640×480 HTTP 200, tabs/search/empty state, full basket math/limits/persistence/reload, sticky receipt, state 3 during spent quota → exposed `MANDI_BUSY` 503 with no key leak, Overview card + sidebar link, mobile single column + bottom bar + dialog sheet with scroll lock/Escape/focus return, 0 console errors). **Post-reset full-board run 36/36 checks**: 18 priced / 0 unavailable, notice `null`, 15 arrival lines rendered (wheat 53,614.8 t, paddy 2,90,297.7 t, rice 11,429.6 t in the reviewed screenshot), 12-press Tab focus trap inside the mobile sheet, 0 horizontal overflow, 0 console errors. Screenshots reviewed (`desktop-basket.png`, `desktop-busy-error.png`, `overview-desktop.png`, `mobile-board.png`, `mobile-sheet.png`, `mobile-overview.png`).
- Cleanup: test `@cropveda.test` users/sessions, probe scripts, screenshots, Chrome profile and temp files removed; real user and live `v1` cache rows untouched.

## 2026-12-30 — AI crop care guide, Groq/Gemini providers and failover

### Added

- **AI provider chain** (`server/src/config.js`, `server/src/services/ai.js`): `LLM_API_KEY` (any OpenAI-compatible endpoint) → `GROQ_API_KEY` (default model `openai/gpt-oss-120b`, `reasoning_effort: 'low'` for `gpt-oss` models) → `GEMINI_API_KEY` (mixed-case alias `Gemini_API_Key` accepted; default `gemini-2.5-flash` through Gemini's OpenAI-compatible endpoint) → `SARVAM_API_KEY` (`sarvam-105b`) → rules. Each configured provider gets its own `LLM_TIMEOUT_MS` budget (default 15 s) and up to two attempts (initial + one corrective retry on invalid JSON after retrying once without `response_format` on 400/422); on timeout, HTTP error or invalid JSON the next provider takes over. `source` is `ai` with the succeeded model as `provider`; `GET /api/meta.aiProvider` reports the primary provider id (`openai`, `groq`, `gemini`, `sarvam` or `rules`).
- **Plant crop-protection prompt** (`PLANT_SYSTEM_PROMPT` + `plant_disease` task): five sections in order — What the leaf shows (identification, symptoms and the harm/loss if ignored), How it spreads, Immediate remedies, Medicine and how to use it (spray timing, coverage, label dose, repeat interval, waiting period, mode-of-action rotation, pollinator safety), Before you act — plus 1–3 optional `medicines[]` cards `{ name, type, purpose, howToUse, safety }` naming active ingredients with formulation for diseased/pest leaves; healthy leaves must return `"medicines": []` and say no medicine is needed. Brand/trade names, banned pesticides, tank-mix recipes and exact numeric doses are forbidden.
- **Medicine sanitisation** in `parseExplanation`: cards capped at 8 input / 3 output; types normalised to `Fungicide`, `Bactericide`, `Insecticide` or `Bio-pesticide` (unknown type drops the card); cards naming banned/severely restricted active ingredients (endosulfan, monocrotophos, methyl parathion, triazophos, phosphamidon, phorate, methamidophos, DDT, lindane, aldrin, dieldrin, chlordane, heptachlor, endrin, toxaphene, pentachlorophenol, mercuric compounds, methyl bromide, captafol, ethylene dibromide, dibromochloropropane, chlordimeform) are dropped; cards whose `howToUse` matches a numeric amount + dose unit (`ml/L/g/kg/mg/teaspoon/pump/bucket/acre/hectare/...`) are dropped. Common field-name variants (`security`/`precautions` → `safety`, `activeIngredient` → `name`, `how_to_apply` → `howToUse`, etc.) are accepted and stored under canonical keys; empty `medicines` is omitted.
- **Five-section rules fallback** (`plantDiseaseRules`): explains harm/loss, spread, low-cost immediate remedies, safe-use basics without naming any medicine (ask local agriculture officer/KVK, follow label dose, spray in cooler hours, cover leaves, repeat interval, waiting period, rotation, PPE) and before-you-act; healthy leaf says no medicine is needed; no `medicines` cards.
- **Frontend**: `ExplanationPanel` accepts `eyebrow`, `rewriteLabel`, `busyLabel`, `errorText` and renders a "Medicine options · active ingredients only" section with `.medicine-card` cards (name, type badge, What it does, How to use, Safety) and the label/officer note; `PlantDiseasePage` uses "AI crop care guide", **Regenerate guide**, "Writing guide…", updated copy and `footnote`.
- **Tests**: `server/test/ai.test.js` now 25 tests (five-section rules and prompt, medicine parsing/caps/sanitisation, field-alias tolerance, Groq/Gemini request shapes, Groq → Gemini failover, all-down rules fallback); `server/test/config.test.js` now 8 tests (Groq/Gemini defaults, priority order, alias); `server/test/helpers.js` fake AI returns plant `medicines`; `server/test/plantDisease.test.js` asserts medicine cards in upload + regeneration responses.

### Changed

- `.env.example` documents `GROQ_API_KEY`/`GROQ_MODEL`, `GEMINI_API_KEY` (alias `Gemini_API_Key`)/`GEMINI_MODEL`, `SARVAM_API_KEY`, `LLM_*` and the provider trial order.
- Docs updated: `docs/features/plant-disease.md`, `docs/features/explainability.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md`, `docs/features/soil-analysis.md`, `README.md`.

### Fixed

- Live guide regeneration surfaced model field-name drift: Groq returned a valid medicine card with `"security"` instead of `"safety"`, so the parser dropped it. The parser now accepts common key aliases and normalises them; covered by a unit test. After the fix two consecutive UI regenerations returned 1 and 3 cards.

### Security

- No API keys or secrets were logged, printed or written to docs. `plant-disease/plant_disease.ipynb` still contains a plaintext Kaggle token in its first cell; revoke/rotate it on Kaggle and remove it before sharing (see the entry below).

### Verified

- `npm run lint` clean; `npm run build` succeeded (Vite 8, `web/dist` regenerated); all **127 Node tests** pass — AI 25, config 8, artifact cache 10, mlClient 3, plantKnowledge 4, soil health 8, weather 29, plantDisease API 11, API 29; pytest **23 passed**.
- Server restarted on the new code: `/api/health` `{ ok: true, database: true, mlService: true }`, `/api/meta.aiProvider: "groq"`.
- Live API + headless Chrome CDP (1440×900 and 360×800): temporary `@cropveda.test` user uploaded a synthetic spotted leaf → `Bell Pepper · Bacterial Spot` 21.7% with 201, cached `leaf.jpg`, bundled guide and Groq `openai/gpt-oss-120b` AI crop care guide (five sections, 3 medicine cards, 3 next steps, footnote); mobile and desktop layout had 0 horizontal overflow and 0 console/network errors; screenshots reviewed. A scan whose photo was wiped by the server restart showed the "Photo cleared from the temporary cache" placeholder while the result and guides stayed. **Regenerate guide** re-ran generation and changed the title with 3 cards.
- Live failover: simulated Groq outage → `gemini-2.5-flash` returned a five-section guide with 2 fungicide cards (~11.4 s); simulated total outage → five-section rules guide (`source: "rules"`, `provider: "CropVeda AI agronomy rules"`, `fallbackReason: "provider_error"`, no `medicines`).
- Cleanup: E2E user, sessions, both test scans, their cache directories, screenshots, Chrome profile and temporary scripts removed; real user rows/cache untouched.

## 2026-12-30 — Plant disease detection (camera + upload)

### Added

- **Plant model wrapper** (`backend/inference/plant_disease_model.py`): lazy, thread-safe loader for `plant-disease/best_indian_crop_disease_effnetb2.pth` (`timm` `tf_efficientnet_b2.ns_jft_in1k`, 76 classes, `drop_rate=0.3`), notebook eval transform (260×260 + ImageNet normalisation), `is_available()`, `class_names()`, `predict_plant_disease_image(path)` returning `{ label, classId, confidence, predictions[top 5], classCount }`; raises `FileNotFoundError` for a missing image and `PlantDiseaseModelUnavailable` when `timm`, weights or labels are missing/unreadable.
- **Sidecar**: `POST /plant-disease { image_path }` with cache-path containment and `PLANT_MODEL_UNAVAILABLE` (503) mapping; `GET /health` and `GET /meta` now report `plantDiseaseAvailable`.
- **Knowledge base** (`server/src/services/plantDiseaseKnowledge.js`): parses the 76 `Crop___Condition` labels into crop, condition and `healthy`; 18-crop list; a hand-written guide for every label (condition type, summary, symptoms, spread, management steps + local agriculture officer note).
- **AI field note**: `plant_disease` prompt stage and `plantDiseaseRules` deterministic fallback in `server/src/services/ai.js` (healthy/diseased, moderate-confidence runner-up, guide-grounded, no chemical doses, officer note).
- **Database**: `plant_disease_scans` table (`id`, `user_id`, `label`, `crop`, `condition`, `healthy`, `confidence` 0–1 check, `predictions` JSONB, `explanation` JSONB, timestamps; index `(user_id, created_at DESC)`). No image or path columns. `npm run db:setup` and the boot check now cover all five tables.
- **API** (`server/src/routes/plantDisease.js`, mounted at `/api/plant-disease`; all owner-only, `no-store`, 404 `SCAN_NOT_FOUND` for foreign/malformed IDs): `POST /` (multipart `image`, analysis limiter), `GET /scans?page&limit`, `GET /scans/:id`, `POST /scans/:id/explanation` (AI limiter), `GET /scans/:id/photo` (`PHOTO_EXPIRED` after TTL/restart), `DELETE /scans/:id` (removes row + cache dir). DTO mapping in `server/src/services/plantScanMapper.js` with `photo: { available, expiresAt, remainingSeconds }` from the cache.
- **Shared upload validation** (`server/src/services/imageUpload.js`): `normalizeUpload()` extracted from the soil route (JPG/PNG/WebP via Sharp decode, 32–12000 px, 50 MP, 5 MB multer limit, EXIF rotate, resize ≤ 1024, JPEG q88) and reused for leaf photos.
- **Runtime cache**: `ARTIFACT_FILES.leaf = 'leaf.jpg'` in the existing per-analysis cache dir (30-min sliding TTL, boot wipe) plus `fileStatus(id, kind)`; soil `status().artifacts` shape unchanged.
- **Frontend** (`/plant-disease`): `PlantDiseasePage.jsx` with upload view + recent scans list and `?s=<scanId>` result view (verdict badge, crop/condition or healthy, confidence, top 5 probability bars, `LeafPhoto` with expiry countdown and "photo cleared" placeholder, `GuideCard`, `ExplanationPanel` with Rewrite note and footnote, delete with `ConfirmAction`). Extracted reusable `CameraCapture.jsx` (secure-context/permission/unsupported messages, camera switch, capture to JPEG), made `UploadPanel.jsx` configurable (soil defaults kept), added optional `onRewrite`/`footnote` to `ExplanationPanel.jsx`. Sidebar **Plant disease** item, Overview **Leaf check** card, History **Leaf scans** button.
- **Tests**: `server/test/plantDisease.test.js` (11 tests: auth, validation, upload → cache + DB + DTO, owner isolation, list/pagination, rewrite, expired photo, delete + cache cleanup, unavailable model 503 with cleanup, rate limits), `server/test/plantKnowledge.test.js` (4), AI plant tests (+3 → 20), artifact cache leaf test (+1 → 10), `server/test/mlClient.test.js` (3), `tests/test_plant_disease_model.py` (6).
- **Documentation**: new `docs/features/plant-disease.md`; updates to `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md` (FR-21–FR-24, M7, verification), `docs/features/explainability.md`, `docs/features/soil-analysis.md`, `tests/README.md`, `README.md`.

### Changed

- `README.md` install command now includes `timm`; `plant-disease/` model files documented.
- `server/src/app.js` mounts the plant router; `server/src/index.js` checks `plant_disease_scans` at boot.
- `server/src/validation.js` adds `requireUuidParam(name, { code, message })`.
- `server/src/services/ai.js`: removed an unused local (`top`) in `plantDiseaseRules` so lint stays clean.

### Security note

- `plant-disease/plant_disease.ipynb` (training notebook, not executed by the app) contains a plaintext Kaggle API token in its first cell. Treat that token as exposed: revoke/rotate it on Kaggle and remove it from the notebook before sharing the file. The token is not printed in docs, logs or chat.

### Verified

- `npm run lint` clean; `npm run build` succeeded (Vite 8, `web/dist` regenerated); pytest **23 passed** (5 pre-existing scikit-learn warnings); Node tests **121 passed** (AI 20, artifactCache 10, mlClient 3, plantKnowledge 4, plantDisease 11, config 7, soilHealth 8, weather 29, API 29); `npm audit --omit=dev` 0 vulnerabilities.
- `npm run db:setup` applied the new table and reported all five tables; server restarted with sidecar `/health` showing `plantDiseaseAvailable: true`.
- Live headless Chrome E2E (1440×900 and 360×800): upload a leaf JPEG → `Apple Scab` on Apple 19.8% with guide, AI field note (`sarvam-105b`) and cached photo; Rewrite note changed the note; camera modal with denied permission showed the clear message and disabled Capture; camera modal with Chrome's fake capture device captured a frame and saved a new scan (`Aphid` on Wheat 12.1%); delete through the recent list removed the scan and photo; Overview Leaf check card, sidebar item and History Leaf scans link present; 0 horizontal overflow, 0 console errors.
- Test user, scans, cache dirs, temporary screenshots and scripts removed afterwards.

## 2026-12-29 — Removed unused legacy Flask app and frontend

### Removed

- Legacy Flask app (`backend/app.py`, previously served on port 5000; process stopped) and its static UI (`frontend/`).
- Legacy-only backend helpers: `backend/database.py`, `backend/model.py`, `backend/preprocessing.py`, `backend/augmentation.py`, `backend/inference/fusion.py` and the outdated `backend/requirements.txt`.
- Legacy Flask test files (`tests/conftest.py`, `test_app_helpers.py`, `test_augmentation.py`, `test_database.py`, `test_fusion.py`, `test_history_and_static_routes.py`, `test_model.py`, `test_preprocessing.py`, `test_soil_data_route.py`, `test_soil_health.py`, `test_voice_api.py`); `tests/test_inference_helpers.py` now keeps only the three fertilizer helper tests.
- Empty legacy `uploads/` runtime folders and their `.gitignore` entry; generated `__pycache__` directories.
- Legacy `soil_records` table DDL and index from `schema.sql`; the empty table (0 rows) was dropped from the configured database.

### Changed

- `server/scripts/setupDb.js` now checks only the four v2 tables (`analyses`, `user_sessions`, `users`, `weather_daily_history`).
- `backend/inference/explainability.py` and `shap_explainability.py` no longer create `uploads/explanations` at import time; the default directory is created lazily only if a caller omits `output_dir` (the sidecar always passes the runtime cache directory).
- `tests/README.md` rewritten for the 17-test Python suite (crop model, fertilizer helpers, report generator, voice service).
- Docs updated: `README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md`, `docs/features/{soil-analysis,explainability,history,voice-report,soil-health-report}.md`.

### Kept

- `backend/` modules imported by `ml_service/server.py`: `inference/{soil_model,crop_model,fertilizer_model,explainability,shap_explainability}.py`, `report/report_generator.py`, `sarvam_voice.py`.
- All Node app code, `models/`, `ml_service/`, `web/` and `server/` code.

### Verification

- `npm run test:py`: 17 passed, 5 warnings (pre-existing scikit-learn unpickle version warnings).
- `npm run lint`: clean.
- `npm run db:setup`: `Database ready. Tables: analyses, user_sessions, users, weather_daily_history`.
- Node server restarted; `GET /api/health` returns `{ ok: true, database: true, mlService: true }`; `/api/auth/session` still reports `weatherEnabled: true`; sidecar on `:5055`, legacy `:5000` no longer listening; `uploads/` stays absent after sidecar startup.

## 2026-12-29 — Farm weather dashboard, history and field note

### Added

- **Weather service** (`server/src/services/weather.js`): server-side Google Weather API v1 client calling five feeds in parallel with `Promise.allSettled` — `currentConditions:lookup`, `forecast/days:lookup` (10 days), `forecast/hours:lookup` (24 h), `history/hours:lookup` (past 24 h) and optional `publicAlerts:lookup` — in metric units with `languageCode=en`. Per-feed in-memory LRU TTL caches (current 10 min, hourly 30 min, daily 60 min, history 60 min, alerts 15 min, geocode 24 h), `?fresh=1` bypass, `WEATHER_TIMEOUT_MS` (2–60 s, default 12 s), one retry on network/5xx, safe error mapping (`WEATHER_KEY_INVALID`, `WEATHER_BUSY`, `WEATHER_UNAVAILABLE` → 503; unconfigured → 200 `{ configured: false }` on the overview), quiet degradation when alerts are unsupported (404) or history fails, and Open-Meteo town search (India first, deduplicated, max 8, 24 h cache).
- **Normalisation, history and advisories** (`server/src/services/weatherNormalize.js`): stable Weather DTO, oldest-first hourly history, `historySummary`, `rainOutlook`, `buildWeatherContext` (PII-free) and `buildAdvisories` — up to 7 deterministic farmer advisories (rain expected / dry window, spray window / breezy / rain / windy, irrigation hold / recent rain / high demand / check, heat stress / severe heat, cold night / frost, UV, thunderstorm, strong wind, fungal risk, low visibility) sorted warning → caution → info.
- **Weather API** (`server/src/routes/weather.js`, behind auth and a 90 requests / 15 min weather limiter; field note also uses the 20 / 15 min AI limiter): `GET /api/weather` (overview, upserting and returning the latest 14 `weather_daily_history` rows as `weather.dailyLog`), `GET /api/weather/search?q=`, `PUT /api/weather/location` (strict Zod body; saved under `users.farm_context.weatherLocation`), `POST /api/weather/explanation` (AI `weather` stage with rules fallback, not stored). `weatherEnabled` added to `GET /api/auth/session` and `GET /api/meta`.
- **AI field note**: `weather` prompt stage and deterministic `weatherRules` fallback in `server/src/services/ai.js`, including the latest recommended crop label when available; the weather key and upstream bodies never reach the client.
- **Database**: `weather_daily_history` table, unique key `(user_id, location_key, observed_date)` and `idx_weather_daily_history_user_date` index in `schema.sql`; `server/src/index.js` checks the table at boot and `server/scripts/setupDb.js` reports it.
- **Weather page** (`/weather`): setup state without a key; inline location search + picker modal; header location chip and **Refresh** (`?fresh=1`); hero with current conditions (local lucide icons only) and **Today** card (high/low, sunrise/sunset, rain outlook); official alerts; advisory cards; auto-generated `WeatherNote` with source badge, **Retry** and **Rewrite note**; 24-hour hourly strip + inline SVG chart; 10-day outlook with range bars and expandable details; past 24-hour history chart + stats; saved daily log table; all-conditions grid; source footer; stale data kept with an inline alert when a refresh fails. `WeatherPeek` card on the Overview links to `/weather`; **Weather** added to the sidebar. All charts/icons are local (inline SVG + `lucide-react`), so the strict CSP is unchanged.
- **Configuration**: `GOOGLE_WEATHER_API_KEY` and `WEATHER_TIMEOUT_MS` documented in `.env.example`; legacy misspelled alias `GOOGLE_WETHER_API` still accepted with a startup warning.
- **Tests**: `server/test/weather.test.js` (29 tests: normalisers, advisories, weather service, field-note rules, configured/unconfigured routes) and weather config tests in `server/test/config.test.js`.
- **Documentation**: new `docs/features/weather.md`; weather updates in `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md` (FR-16–FR-20, NFR updates, verification) and `README.md`.

### Fixed

- `server/test/ai.test.js` "unknown stages throw" now uses a genuinely unknown stage (`pest`) because `weather` is now a supported explanation stage.

### Changed (environment and operations — not repo code)

- Corrected the weather key line in `.env` to the canonical `GOOGLE_WEATHER_API_KEY=AIza…` form with the "100 requests per day" note moved to its own comment line (the earlier line mixed quotes/equals/comment characters); the server now starts without the legacy alias warning.
- Applied `schema.sql` with `npm run db:setup`, creating `weather_daily_history` alongside the existing tables.
- Restarted the Node server so it loads the corrected `.env`.

### Verified

- `npm run lint` clean; `npm run build` succeeded (Vite 8, `web/dist` regenerated); `npm run test:py` 79 passed; all 99 Node tests pass (AI 17, artifact cache 9, config 7, soil health 8, weather 29, API 29/29 on its latest clean run — full `npm test` runs intermittently showed 97/99 or 95/99 when pre-existing API tests hit transient remote-Supabase 500/503 errors such as `ENOTFOUND` and `read ECONNRESET`); live probe against the running server confirmed `weatherEnabled: true`, town search, location save, overview with real Google data (current, today, hourly, daily, history, alerts, advisories, `dailyLog`), `?fresh=1`, and AI field note (`source: "ai"`); a signed-in browser session saved Darbhanga, Bihar and loaded the dashboard and field note.
- Test users, analyses, weather log rows and temporary scripts created during verification were removed; a real account created separately was left untouched.

## 2026-12-29 — Repository cleanup

### Removed

- Generated coverage and test artifacts: `htmlcov/`, `.coverage`, `coverage.json`, `test-reports/`, `.pytest_cache/`, and all `__pycache__/` folders.
- Old test-suite archive `backend-test-suite.zip` and the empty `backend-test-suite/` folder (the maintained suite lives in `tests/`).
- Empty Postman scaffolding (`.postman/`, `postman/`) that contained no collections.
- Unused legacy tooling configs: `.eslintrc.json` (v2 uses flat `eslint.config.js`), `.prettierrc` (Prettier is not installed or used), and `jsconfig.json` (pointed only at the legacy `frontend/` folder).
- Stale `backend/test_report_generator.py`, an uncollected older report test file that fails against the current report generator.
- Legacy Flask runtime uploads (`uploads/raw`, `processed`, `explanations`, `reports`: about 36 MB of repeated test uploads; `soil_records` had 0 rows) and the empty typo folder `uploads/augumented/`. The standard empty upload folders are kept so the legacy app keeps working.
- Temporary verification logs `runtime/logs/test-output.txt` and `runtime/logs/test-py-output.txt`.
- Empty unused `frontend/css/` and `frontend/js/` folders; legacy templates load `frontend/style.css` and `frontend/app.js` from the `frontend/` root.
- Unreferenced scratch file `backend/report/report_template.py`, which wrote prototype files to a hard-coded `/mnt/data/...` path and was not imported anywhere.

### Kept intentionally

- Empty `uploads/*` runtime folders required by the running legacy Flask app (ignored by git), `runtime/cache` for the v2 artifact cache, live server logs, and `.vscode/settings.json` for running pytest from VS Code.

### Changed

- `.gitignore` now ignores legacy Flask runtime `uploads/`.
- `runtime/smoke.mjs` generates its own small JPEG sample with `sharp` instead of reading from `uploads/raw/`, and removes its temporary `smoke-report.pdf` and `smoke-voice.wav` after a run.
- API examples in `docs/API.md` and `docs/features/soil-analysis.md` use a generic `soil-photo.jpg` path instead of the removed `uploads/raw/example.jpg`.

### Verified

- `npm run lint` clean; `npm run test:py` 79 passed; `node runtime/smoke.mjs` passed against the live server and sidecar; `GET /api/health` returns `{ ok: true, database: true, mlService: true }`.

## 2026-12-29 — CropVeda AI v2

### Added

- **Node.js API** (`server/`): Express 5 app, config validation, pg pool, Helmet CSP and security headers, `express-session` + `connect-pg-simple` sessions, per-session CSRF tokens + Origin checks, rate limiters, pino logging, Zod validation, generic error shape, `/api/health` and `/api/meta`.
- **Authentication and profile**: email/password registration and login (Argon2id), optional Google Sign-In via Google Identity Services (`google-auth-library`, button hidden without `GOOGLE_CLIENT_ID`), logout, `GET /api/auth/session`, `PATCH /api/me`; no Farm ID anywhere.
- **Three-stage analysis API**: `POST /api/analyses` (photo upload with Multer + Sharp normalisation to JPEG ≤1024 px, EXIF stripping, pixel/size limits), `POST /api/analyses/:id/crop` (top 5 crops), `POST /api/analyses/:id/fertilizer` (fertilizer + SHAP + seven-parameter health check), explanation regeneration, owner-only artifact serving, PDF report streaming, server-composed voice summary, paginated history, active analysis, delete with cache cleanup.
- **Runtime artifact cache** (`server/src/services/artifactCache.js`): `runtime/cache/analyses/<uuid>/` with sliding TTL (default 30 min), boot wipe, expiry cleanup, no-revival of expired entries; images/paths never stored in the database.
- **AI explanation service** (`server/src/services/ai.js`): Sarvam `sarvam-105b` or OpenAI-compatible provider, PII-free prompts, strict JSON parsing/validation, single corrective retry on invalid JSON within the same timeout, retry without `response_format` when rejected, deterministic agronomy-rules fallback (`not_configured`, `timeout`, `provider_error`, `invalid_response`), static agronomy notes (`agronomyKnowledge.js`), per-stage cached explanations.
- **Python ML sidecar** (`ml_service/server.py`): token-protected Flask service wrapping the existing inference/report/voice modules (`/health`, `/meta`, `/soil`, `/crop`, `/fertilizer`, `/report`, `/voice`) with optional cache output directory passed to the legacy Grad-CAM/SHAP helpers; auto-started and health-checked by the Node server.
- **React frontend** (`web/`): React 19 + Vite 8 + React Router 7 SPA with Login/Register, Overview, Soil Health Type (drag/drop, file picker, camera capture, Grad-CAM compare slider), Crop Recommendation, Fertilizer & Deficiency Check (gauge, parameter table, lazy SHAP image, report download, voice playback), History (pagination, reopen, confirm delete), Settings (profile + preferred language); hand-written CSS design system (parchment/loam palette, Fraunces/Instrument Sans/JetBrains Mono self-hosted), responsive layout, error/empty/loading states, accessible controls.
- **Database**: `schema.sql` extended idempotently with `users`, `user_sessions`, `analyses` (+ indexes); `npm run db:setup` (`server/scripts/setupDb.js`); boot-time schema check. Legacy `soil_records` untouched.
- **Tests**: `server/test/` suite (69 tests: API 29, AI 17, artifact cache 9, soil health 8, config 6) using `node --test` + `supertest`; ESLint flat config (`npm run lint`); existing pytest suite still green (79 passed).
- **Documentation**: `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATABASE.md`, `docs/REQUIREMENTS.md` (verification results), and `docs/features/*.md` rewritten for v2.

### Fixed / changed during verification

- **CSP `media-src`**: added `mediaSrc: ["'self'", 'data:', 'blob:']` in `server/src/app.js`; previously `default-src 'self'` blocked the voice summary's `data:audio/wav;base64,...` playback (`MEDIA_ELEMENT_ERROR: Media load rejected by URL safety check`). CSP regression assertions added to `server/test/api.test.js` (checks `media-src`, and no `unsafe-inline`/`unsafe-eval` in `script-src`).
- **Database pool resilience**: raised `idleTimeoutMillis` to 60 s and `connectionTimeoutMillis` to 20 s and enabled TCP `keepAlive` in `server/src/db.js` after a transient remote DNS/pool timeout surfaced during mobile browser E2E.
- **UX polish**: history and overview items now show date and time so same-day tests are distinguishable; sidebar user name shows the full name on hover when truncated.
- **Auth router scoping**: `/analyses` authentication scoped with `router.use('/analyses', requireAuth)` so unknown `/api/*` paths still return JSON 404 instead of 401.

### Verified

- `npm run lint` clean; `npm test` 69/69 passed; `npm run test:py` 79 passed; `npm run build` succeeded; `npm audit --omit=dev` 0 vulnerabilities.
- Live browser E2E (desktop 1440×900 and mobile 390×844, headless Chrome): register → soil → crop → fertilizer → report PDF → Hindi voice summary (WAV played) → history → settings → logout/login → server restart with session persistence and expired-image placeholders. No page errors; no horizontal overflow at 390 px.
- Live AI: soil/crop/fertilizer explanations returned `source: "ai"` (`sarvam-105b`); rules fallback and "Rewrite note" recovery observed on a fertilizer call.
- E2E test data, cache directories and temporary scripts were removed afterwards.

### Notes

- Legacy Flask app (`backend/`, `frontend/`, port 5000) was not modified in this rebuild except the optional `output_dir` parameter on Grad-CAM/SHAP helpers (default behaviour unchanged) and legacy report generator accepting `farm_name` for the header field.
- Google Sign-In live flow is untested without a configured `GOOGLE_CLIENT_ID`; routes are covered by mocked unit/API tests.

## 2026-12-29 — Legacy Flask app documentation

### Added

- `schema.sql` — DDL for the `soil_records` table and `idx_soil_records_version` index, for setting up a fresh PostgreSQL/Supabase database.
- Documentation:
  - `README.md` — overview, setup, run, test instructions, project structure, known issues.
  - `docs/ARCHITECTURE.md` — folder roles, startup order, request flows, storage, extension guide.
  - `docs/API.md` — every route with request fields, responses, errors, examples.
  - `docs/DATABASE.md` — table schema, queries, setup, migration steps, common errors, schema drift note.
  - `docs/features/soil-analysis.md`
  - `docs/features/soil-health-scoring.md`
  - `docs/features/explainability.md`
  - `docs/features/soil-health-report.md`
  - `docs/features/voice-report.md`
  - `docs/features/history.md`
  - `CHANGELOG.md` (this file).

### Changed (environment and operations — not repo code)

- Applied `schema.sql` to the Supabase database configured in `.env`; created `soil_records` (18 columns) and `idx_soil_records_version`.
- Restarted the Flask dev server so it loads the current `DATABASE_URL` from `.env`.
- Verified the full flow over HTTP: `POST /upload` → `POST /soil-data` (soil/crop/fertilizer models, Grad-CAM, SHAP, soil health score, DB insert) → `GET /api/history` → `POST /generate-report` → PDF download → explanation images served. Test row and generated files were removed afterwards.
- Installed missing Python packages required to run: `torchvision==0.27.1` (with `torch==2.12.1`, replacing the mismatched `torchvision 0.24.1`), `xgboost`, `shap`, `grad-cam`, `reportlab`, `sarvamai`, `pytest`, `pytest-cov`.
- Test run: `python -m pytest` → **79 passed**.

### Notes

- No application code (`backend/`, `frontend/`, `tests/`) was modified in the legacy documentation pass.
- No history data was migrated from the previous database; the new `soil_records` table started empty.
