# Deployment on Vercel (Container Runtime)

## 1. Purpose

Run the whole CropVeda AI app (Node/Express API, built React SPA and the Python ML sidecar) on Vercel as one container, without a second host for the Python models. Live production URL: **https://cropveda-ai.vercel.app** (project `cropveda-ai`, region `dub1`).

## 2. How it works

- **One image, two processes.** A root [`Dockerfile`](../../Dockerfile) builds a multi-stage image:
  1. `web` (`node:22-bookworm-slim`, pinned by digest): `npm ci` + `npm run build` produces `web/dist`.
  2. `node-deps` (`node:22-bookworm-slim`, same digest): `npm ci --omit=dev` for production Node modules.
  3. `runtime` (`python:3.13-slim-bookworm`, pinned by digest): installs `ca-certificates`, `libgomp1`, `libstdc++6`, creates `/opt/venv`, installs CPU-only `torch==2.13.0+cpu` and `torchvision==0.28.0+cpu` from the PyTorch CPU index only, then `pip install -r ml_service/requirements.txt` (all remaining packages exact-pinned from PyPI). It copies the Node 22 binary, production node_modules, built SPA, `server/`, `backend/`, `ml_service/`, `models/` (including `checksums.sha256`), the two runtime files of `plant-disease/` and `schema.sql` — **not** `.env.example`. It runs as non-root user `cropveda` (uid 10001) with `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=80`, thread limits (`ML_TORCH_THREADS=1`, `OMP/MKL/OPENBLAS_NUM_THREADS=1`) and `CMD ["node", "server/src/index.js"]`.
- **Vercel preset.** [`vercel.json`](../../vercel.json) sets `"framework": "container"` and `"regions": ["dub1"]`. Vercel builds the root Dockerfile as an OCI image and routes all traffic to port 80 ([Container Runtime docs](https://vercel.com/docs/functions/runtimes/container)). `vercel.json` is the source of truth for the framework preset even if `vercel project inspect --json` shows `framework: null`.
- **Startup inside the container.** `server/src/index.js` loads env from the Vercel project, checks the database, then `ensureMlService()` spawns `python3 -u -m ml_service.server` on `127.0.0.1:5055` with `ML_INTERNAL_TOKEN`. Soil/crop/fertilizer models load at sidecar import; the leaf model loads on the first leaf scan. The Node server listens on port 80 only after the sidecar answers `/health`.
- **Shared cache directory.** `SOIL_CACHE_DIR=/tmp/cropveda-cache` is passed to both Node (`ArtifactCache`) and the spawned Flask sidecar, so generated Grad-CAM/SHAP images, `leaf.jpg` and `report.pdf` keep the existing path-containment contract. `/tmp` is per-instance and non-persistent.
- **State lives in Supabase PostgreSQL.** Users, `user_sessions` (connect-pg-simple), analyses, weather log, leaf scans, Mandi cache and daily usage/budget counters (`usage_counters`) are in the database, so sessions, history and limits survive container restarts and are shared across instances.
- **Graceful sidecar fallback.** If the sidecar cannot start, `server/src/index.js` logs `ML sidecar unavailable; continuing without ML services` and keeps serving the app instead of exiting. `/api/health` returns 503 `{"ok":false}` (no dependency details) and ML routes return their normal 503 errors.
- **Database connection uses the Supabase pooler as a least-privilege role with verified TLS.** `DATABASE_URL` points at `aws-1-eu-west-1.pooler.supabase.com:6543` (transaction pooler, user `cropveda_app.<project-ref>`, database `postgres`) with **no `sslmode` query parameter**, and `DATABASE_CA_CERT` holds the Supabase Root 2021 CA PEM (single line with literal `\n`). `db.js` `sslConfigFor()` uses `{ rejectUnauthorized: true, ca }`; production refuses to start if the remote DB has no CA cert or uses `sslmode=disable/allow/prefer`. The `cropveda_app` role can only SELECT/INSERT/UPDATE/DELETE on the seven app tables (no DDL, no `BYPASSRLS`, 15 s statement timeout); role setup SQL is in `docs/DATABASE.md`. `ADMIN_DATABASE_URL` is used only locally for `npm run db:setup` and is not set on Vercel. Do not use `?sslmode=require`: `pg` treats it as verify-full without the custom CA and fails with `self-signed certificate in certificate chain`. The direct `db.<ref>.supabase.co` host is IPv6-only and flaky on IPv4 networks.
- **Security hardening in the image.** Model artifacts are verified against `models/checksums.sha256` before loading (`weights_only=True` for `.pth`); the sidecar caps image pixels at 25M and disables `ImageMath.eval`; ReportLab dynamic text is XML-escaped; public `/api/health` returns only `{ ok }` and `/api/meta` omits the AI provider id; session cookies use a 30-day absolute cap; feature budgets/login throttling live in `usage_counters` and the CPU concurrency gate defaults to 2.
- **Reverse proxy settings.** `TRUST_PROXY=1`, `COOKIE_SECURE=true`, `NODE_ENV=production`, `APP_ORIGIN=https://cropveda-ai.vercel.app` so `req.secure`, the `Secure` session cookie, CSRF Origin checks and IP rate limits work behind Vercel's proxy.
- **Upload cap.** Vercel Functions reject request bodies above 4.5 MB before they reach the container, so production sets `UPLOAD_MAX_BYTES=4400000` (just under 4.5 MB). The app's own 413 `PAYLOAD_TOO_LARGE` error is returned instead of a platform error for uploads between 4.4 MB and 5 MB; the default 5 MB limit stays in local development.
- **CSP/static files unchanged.** Express serves `web/dist` with Helmet CSP, HSTS and long-lived immutable asset caching; the React app calls only same-origin `/api` routes.

Container limits that matter (Vercel Hobby): 2 GB memory / 1 vCPU, 300 s function duration, 4.5 MB request body, containers scale down after 5 minutes without traffic (`SIGTERM`, 30 s grace), compressed image limit 2 GB. The built image is about 3.5 GB uncompressed and Vercel's build cache measured about 1.26 GB compressed.

## 3. Files involved

| File | Role |
|---|---|
| `Dockerfile` | Three-stage image build with base images pinned by digest (web build, production Node deps, runtime with Node 22 + Python 3.13 venv + models); CPU torch/torchvision pinned from the PyTorch CPU index |
| `.dockerignore` | Excludes `.env`, `node_modules`, `web/dist`, `runtime`, `.git`, `.github`, `plant-disease/last_checkpoint.pth`, tests, docs, logs from the Docker build context |
| `vercel.json` | Container framework preset and `dub1` region |
| `ml_service/requirements.txt` | Exact-pinned Python dependencies (Flask, numpy, timm, scikit-learn, xgboost, shap, matplotlib, Pillow, grad-cam, reportlab, sarvamai, python-dotenv); torch/torchvision are installed separately from the PyTorch CPU index |
| `models/checksums.sha256` | SHA-256 manifest for all model files + leaf labels; verified in `backend/inference/model_integrity.py` before loading |
| `server/src/index.js` | Continues without the ML sidecar when it cannot start (warning log); otherwise unchanged boot, graceful shutdown, checks `usage_counters` at startup |
| `.gitignore` | Ignores `.vercel/` and Vercel's env files (`.env*`) |
| `server/src/config.js`, `server/src/db.js`, `server/src/services/sidecar.js` | Read Vercel env vars, `DATABASE_CA_CERT` normalization and verified TLS selection for the pooler, sidecar spawn on `127.0.0.1:5055` with `SOIL_CACHE_DIR` and thread limits |
| `.github/workflows/security.yml` | CI: lint, i18n check, frontend build, `npm audit --omit=dev`, pytest |
| `docs/features/deployment.md` | This document |

## 4. How to deploy

Prerequisites: Vercel CLI access to the account/team that owns the project, the production env values, and `schema.sql` already applied to the Supabase database (`npm run db:setup`).

```bash
# One-time: create and link the project, force the container preset
npx --yes vercel@latest project create cropveda-ai
npx --yes vercel@latest link --project cropveda-ai
npx --yes vercel@latest project update cropveda-ai --framework container

# Production environment variables (run once per variable; values are never committed)
npx --yes vercel@latest env add DATABASE_URL --environment production --value "<cropveda_app pooler URL without sslmode>"
npx --yes vercel@latest env add DATABASE_CA_CERT --environment production --value "$(awk 'BEGIN{ORS=\"\\\\n\"} {print}' supabase-root-2021-ca.pem)"
# ...repeat for every variable in the table below

# Build the image on Vercel, deploy and alias production
npx --yes vercel@latest deploy --prod --force
```

Vercel CLI environment variables used in production (all names, no values):

| Variable | Value / note |
|---|---|
| `DATABASE_URL` | Supabase transaction pooler for the least-privilege role: `postgresql://cropveda_app.<ref>:<url-encoded-password>@aws-1-eu-west-1.pooler.supabase.com:6543/postgres` — no `sslmode` parameter |
| `DATABASE_CA_CERT` | Supabase Root 2021 CA certificate PEM as a single line with literal `\n` separators; required for verified TLS in production |
| `SESSION_SECRET`, `ML_INTERNAL_TOKEN` | Same random secrets as local `.env` (length rules unchanged); `SESSION_SECRET` also signs stateless anonymous CSRF tokens |
| `APP_ORIGIN` | `https://cropveda-ai.vercel.app` (must exactly match the browser origin) |
| `NODE_ENV`, `TRUST_PROXY`, `COOKIE_SECURE` | `production`, `1`, `true` |
| `SOIL_CACHE_DIR` | `/tmp/cropveda-cache` |
| `UPLOAD_MAX_BYTES` | `4400000` (below Vercel's 4.5 MB body cap) |
| `ML_SERVICE_AUTOSTART`, `ML_SERVICE_URL` | `true`, `http://127.0.0.1:5055` (defaults; explicit here) |
| `SARVAM_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_WEATHER_API_KEY`, `GOOGLE_CLIENT_ID`, `DATA_GOV_API_KEY` | Optional feature keys (same meaning as `.env.example`; `GEMINI_API_KEY` is the canonical name for the local `Gemini_API_Key`). `DATA_GOV_API_KEY` is the canonical data.gov.in Mandi key (the legacy `CEDA_API_KEY` still works as a fallback with a startup warning; remove it once `DATA_GOV_API_KEY` is set). Changing any env var requires a fresh deployment |

Check a deployment: `npx --yes vercel@latest inspect <deployment-url> --json`, `npx --yes vercel@latest logs --deployment <deployment-url>`, or `curl https://cropveda-ai.vercel.app/api/health`.

### Local container test

```bash
docker build -t cropveda-ai:local .
# .env.prod-local: local .env values with the cropveda_app pooler DATABASE_URL
# (no sslmode), DATABASE_CA_CERT, NODE_ENV=production, PORT=8080, HOST=0.0.0.0,
# APP_ORIGIN=http://localhost:8080, COOKIE_SECURE=false, TRUST_PROXY=0,
# SOIL_CACHE_DIR=/tmp/cropveda-cache, ML_SERVICE_AUTOSTART=true,
# ML_SERVICE_URL=http://127.0.0.1:5055
docker run --rm --name cropveda-test --env-file .env.prod-local -p 8080:8080 cropveda-ai:local
```

`/api/health` returns `{"ok":true}` in this setup. Because `NODE_ENV=production` requires a CA for a remote database, include `DATABASE_CA_CERT` (or point at a local Postgres).

## 5. Configuration notes

- Local development is unchanged: `npm run build && npm start` uses `DATABASE_URL` from `.env`, binds `127.0.0.1:4000`, writes artifacts to `runtime/cache` and spawns the sidecar from the local Python.
- `npm run build` still writes `web/dist`; the Docker build runs the same Vite build and copies it to `/app/web/dist`.
- `ml_service/requirements.txt` is also the pinned reference for manual installs (`pip install -r ml_service/requirements.txt`).
- The bucket of build context excluded by `.dockerignore` keeps `.env` out of the image, so secrets come only from Vercel project env.

## 6. Errors and edge cases

- **`FUNCTION_INVOCATION_FAILED` with `self-signed certificate in certificate chain`** — either `DATABASE_URL` contained `sslmode=require`, or `DATABASE_CA_CERT` was missing/wrong. Remove the query parameter from the pooler URL, set `DATABASE_CA_CERT` to the Supabase Root 2021 CA PEM (single line with literal `\n`) and redeploy (env changes require a new deployment).
- **`DATABASE_CA_CERT is required in production for a remote database`** — production boot check rejected a remote DB without CA verification. Add `DATABASE_CA_CERT` and redeploy. **`permission denied for table ...`** — the `cropveda_app` role lacks a grant after a schema change; re-run the grants in `docs/DATABASE.md` (or run `db:setup` with `ADMIN_DATABASE_URL` locally).
- **Env var changes do not apply to existing deployments** — run `vercel deploy --prod --force` after editing env vars.
- **First request after idle is slow** — containers scale down after 5 minutes without traffic. In the first production start the logs showed: artifact cache ready, sidecar spawn, sidecar ready 15.6 s later, server listening (~16 s cold start). Subsequent requests were 0.2–1.5 s (ML calls 2–11 s).
- **Temporary artifacts are lost on scale-down/restart** — `/tmp/cropveda-cache` is not shared. Grad-CAM/SHAP images, cached leaf photos and generated `report.pdf` return the normal expired/404 state until regenerated; predictions, explanations, history and voice still work because they are in PostgreSQL or recomputed.
- **Sidecar missing or slow** — Node still starts after the 180 s startup timeout (`ML_STARTUP_TIMEOUT_MS`) and logs a warning; ML endpoints return 503. Check `/app/runtime/logs/ml-service.log` inside the container (not exposed publicly) or the Vercel runtime logs.
- **Uploads between 4.4 MB and 5 MB** — rejected by the app with 413 `PAYLOAD_TOO_LARGE` because of `UPLOAD_MAX_BYTES=4400000`; larger bodies are rejected by the Vercel platform before reaching the app.
- **`www.cropvedaai.com` / custom domains** — not attached to the project. If a custom domain is added, update `APP_ORIGIN` to that exact origin and redeploy, and add the same origin to Google OAuth Authorized JavaScript origins.
- **Google Sign-In returns 403 "The given origin is not allowed for the given client ID."** — the Vercel origin must be added to the Google Cloud OAuth client's Authorized JavaScript origins (`https://cropveda-ai.vercel.app`). The button is rendered because `GOOGLE_CLIENT_ID` is configured; email/password auth is unaffected.
- **Deployment protection** — the project has `ssoProtection.deploymentType: "all_except_custom_domains"` in its settings, but production requests to `https://cropveda-ai.vercel.app` (including browser-like `Accept: text/html` navigations) were served the app directly in verification. If a login wall ever appears, turn off Vercel Authentication / Deployment Protection for the project or use a custom domain.

## 7. Tests and verification

### Security remediation redeploy (2026-12-31, deployment `dpl_C1M2Fn21yN9Tope8DeTJBhPJwfRK`)

Redeployed with the least-privilege `cropveda_app` pooler `DATABASE_URL`, `DATABASE_CA_CERT` (Supabase Root 2021 CA), and all audit fixes. Automated live smoke: **14/14 checks passed**.

| Check | Result |
|---|---|
| `GET /api/health` | 200 `{"ok":true}` (single key, `Cache-Control: no-store`) |
| `/` and `/privacy` | 200 app HTML; CSP (`default-src 'self'`, `script-src 'self'`, no `unsafe-eval`), HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` present |
| `GET /api/meta` | 200; keys `soilClasses, cropLabels, categoricalOptions, fertilizerClasses, fertilizerFeatureKeys, voiceLanguages, googleSignInEnabled, weatherEnabled, mandiEnabled` — no `aiProvider` |
| Anonymous `GET /api/auth/session` | 200 with stateless `v1.<exp>.<nonce>.<sig>` CSRF token, `user: null`, `maxUploadBytes: 4400000`, **no `Set-Cookie`** |
| Anonymous CSRF enforcement | Register without token → 403 `CSRF_TOKEN_INVALID`; with stateless token and invalid body → 400 `VALIDATION_ERROR` |
| Register QA user | 201, cookie flags `HttpOnly+Secure+SameSite=Lax`, `hasPassword: true`, `googleLinked: false` |
| Second-session login + password change | Wrong current password → 401 `INVALID_CURRENT_PASSWORD`; correct change → 200 with rotated CSRF; old CSRF → 403; other session → 401 |
| `GET /api/me/export` | 200, `Content-Disposition: attachment; filename="cropveda-my-data.json"`, `no-store`, arrays `analyses`/`plantScans`/`weatherHistory`, no password hash |
| Google link/unlink | Fake Google credential → 401 `GOOGLE_TOKEN_INVALID` (server-side verification reached); `DELETE /api/me/link-google` with password → 200 `googleLinked: false` |
| Soil analysis | 201 in 2.3 s (sidecar model checksum verification + upload + daily budget + concurrency gate all exercised) |
| Plant disease scan | 201 in 4.3 s (lazy EfficientNet-B2 load with checksum verification) |
| Account deletion | Wrong `confirm` → 400; wrong password → 401; correct `DELETE` → 200; session user null; subsequent login with deleted credentials → 401 |
| DB role & TLS | Production boot succeeds through `cropveda_app.<ref>@...pooler.supabase.com:6543` with `rejectUnauthorized: true` CA verification; local role verification confirmed DDL denied and `rolsuper`/`rolbypassrls` false |

Still externally blocked: live Google Sign-In button on the Vercel origin (Google 403 until the origin is registered in Google Cloud Console). Temporary QA user was deleted by the test flow itself.

**Follow-up full-feature integration smoke (2027-01-01, 18/18 passed, before the data.gov.in Mandi migration):** anonymous stateless CSRF token with no cookie; cross-origin `POST /api/auth/register` → 403; register 201; soil analysis 201 (9.9 s); crop result `Rice` (3.1 s); fertilizer result `NPK`, confidence 0.998 (4.8 s); bilingual AI soil explanation (`source: ai`, `openai/gpt-oss-120b`, `translations.hi` present, 2.2 s); PDF report `%PDF-` 66,345 bytes (0.7 s); Hindi voice WAV ~1.7 MB base64 (7.4 s); weather location save + `GET /api/weather?fresh=1` + AI weather field note (0.7–2.4 s); Mandi Bhav `state=27` with 18 items (1.8 s); plant disease scan 201 (4.8 s) + cached JPEG photo; `GET /api/me/export` contained the new analysis and scan; `DELETE /api/me` 200 → session user null → relogin 401. Temporary QA account deleted by the flow.

**Browser UI check on production (in-app Chromium, 2027-01-01):** `/privacy` renders the full notice with no console errors; `/signup` form registration lands on the signed-in overview (`Good morning, QA`); `/settings` shows **Sign-in & security** and **Data & privacy** cards with Google link status and password/delete forms; the `हिं` toggle translates the page and updates `document.title` and `<html lang="hi">` and persists `cropveda.locale`; back to `EN` restores English; deleting the account through the UI redirects to `/login`, `/api/auth/session` returns `user:null` with a fresh stateless token, and no console errors were logged.

### Initial deployment verification (2026-12-31, deployment `dpl_E3GriGRVEoKZaRn4VF4kvLygzZ3Z`)

Verified on 2026-12-31 against `https://cropveda-ai.vercel.app` (deployment `dpl_E3GriGRVEoKZaRn4VF4kvLygzZ3Z`, region `dub1`, memory 2048 MB, timeout 300 s, runtime `container`). Notes: `/api/health` returned the older verbose shape at that time; the security redeploy now returns `{"ok":true}`. The DB then connected with permissive TLS as `postgres`; production now uses `cropveda_app` + verified CA TLS.

| Check | Result |
|---|---|
| `GET /api/health` | 200 `{"ok":true,"database":true,"mlService":true}` (pre-hardening shape) |
| `GET /`, `/login`, `/signup`, `/fertilizer` with browser navigation headers | 200 app HTML (title "CropVeda AI — soil, crop & weather advisory"), no Vercel SSO page; CSP and HSTS headers present |
| Static assets referenced by `index.html` | 200, `cache-control: public, max-age=31536000, immutable` |
| `GET /api/meta`, `GET /api/auth/session` | 200; meta lists model labels; session returns CSRF token, Google client ID and runtime config with `maxUploadBytes: 4400000` |
| Register → session → logout | 201 / 200 / 200; `Set-Cookie: cropveda.sid=…; Path=/; HttpOnly; Secure; SameSite=Lax` |
| Soil upload `POST /api/analyses` (synthetic 512×512 JPEG) | 201 in 3.7 s, soil result returned |
| `POST /api/analyses/:id/crop` | 200 in 2.6 s, top crop list returned |
| `POST /api/analyses/:id/fertilizer` | 200 in 2.9 s, fertilizer result + health + SHAP returned |
| `POST /api/analyses/:id/explanation/soil` | 200 in 1.8 s, bilingual AI explanation returned (one provider 429 fell back to the next provider) |
| `POST /api/analyses/:id/report` | 200 PDF (`%PDF-`, 66,345 bytes) in 0.5 s |
| `POST /api/analyses/:id/voice` (`hi-IN`) | 200 WAV, base64 audio 1.76 MB, Hindi text, in 7.3 s |
| `POST /api/plant-disease` (synthetic 640×640 leaf JPEG) | 201 in 11.2 s on first call (lazy model load), scan returned; `GET …/photo` 200 JPEG; delete 200 |
| `DELETE /api/analyses/:id` | 200 |
| `GET /api/weather` (no saved location), `PUT /api/weather/location` (Nashik), `GET /api/weather?fresh=1` | 200 / 200 / 200 in 1.1 s; `configured:true`, current conditions and 10 daily rows returned; `weather.googleapis.com` reachable from Vercel |
| `GET /api/mandi/overview?state=27` | 200 in 2.2 s; `configured:true`, 18 items returned from PostgreSQL/CEDA cache (pre-migration run; now data.gov.in with 25 items) |
| Local Docker image (`cropveda-ai:local`, port 8080) | Same full flow (including plant scan and voice) passed; `/api/health` `{ok:true,database:true,mlService:true}`; SPA fallback `/login`, `/fertilizer` returned app HTML |
| Build cache | compressed build cache ~1.26 GB; image contains Node 22, Python 3.13 venv and model files for soil/crop/fertilizer/leaf disease |

Temporary QA accounts (`qa.*@example.com`) created during verification were deleted from PostgreSQL and their analyses/scans removed by cascade; no secrets were written to docs or git.

Not verified live: Google Sign-In (needs the Vercel origin in Google Cloud OAuth origins), browser camera capture on the Vercel HTTPS origin (HTTPS satisfies `getUserMedia`; local browser verification is in `docs/REQUIREMENTS.md`), and sidecar-unavailable fallback on Vercel itself (the container ran the sidecar successfully; the fallback is in `server/src/index.js`).

Automated checks after the security remediation (2026-12-31): `npm run lint` clean, `npm run build` succeeds (pre-existing >500 kB chunk warning only), `node web/scripts/check-i18n.mjs` reports 1,300 keys / 889 literal `t()` calls across 47 files, full `npm test` 161/161 pass, `npm run test:py` 28 pass, `npm audit --omit=dev` 0 vulnerabilities.

Automated checks after the Mandi date calendar (2027-01-01): `npm run lint` clean, `npm run build` succeeds (`web/dist/assets/index-CZ80m2wy.js` 680.83 kB, `index-CXR0ipND.css` 142.13 kB; pre-existing >500 kB chunk warning only), `node web/scripts/check-i18n.mjs` reports 1,318 keys / 906 literal `t()` calls across 47 files, full `npm test` **171/171** pass (Mandi 34/34), `npm run test:py` 28 pass, `npm audit --omit=dev` 0 vulnerabilities. The Mandi calendar UI was verified against a temporary fixture API (51/51 browser checks at 1440/768/360 px, no live CEDA calls); details in `docs/features/mandi-bhav.md` and `docs/REQUIREMENTS.md` §9 (FR-36).

**Mandi Bhav data.gov.in migration — local verification (2027-01-01, before production redeploy):**

- Automated: `npm run lint` clean; `node web/scripts/check-i18n.mjs` OK (1,340 keys, 909 literal `t()` calls, 47 files); `npm run build` succeeds (2,318 modules; `index-BcYGdVCQ.js` 698.71 kB, `index-DqLOiVWS.css` 145.58 kB; only the pre-existing >500 kB chunk warning); `npm run test:py` 28 passed; `npm audit --omit=dev` 0 vulnerabilities. `npm test` full run: 172 tests, 171 pass, 1 fail — the one failure was a transient remote Supabase timeout in `plantDisease.test.js` ("Plant Disease API - limits" register helper returned 500); standalone re-runs passed (`plantDisease.test.js` 11/11, `mandi.test.js` 35/35).
- Live API check with the real `DATA_GOV_API_KEY` through the local Node server (`verify-live-mandi.mjs`, temporary `@cropveda.test` user deleted afterwards): **57/57 checks passed**. First All India load took ~5.0 s (single-flight full-feed refresh, 9 pages / 8,388 records); response had `provider: "data-gov-in"`, `source.name: "data.gov.in"`, `feedAnchorDate`/`dataAsOf: "2027-01-01"`, `availableDates: ["2027-01-01"]`, 25 priced items / 0 empty / 0 unavailable, all 25 local WebP paths, `arrival: null` on every item and no `commodityId`; sample aggregates: wheat modal 2916.2 (min 1950, max 9200), Punjab (state 3) 1 priced, Uttar Pradesh (9) 11, Maharashtra (27) 18, Tamil Nadu (33) 3. Dated anchor request works; unsaved past `2025-06-15` → 404 `MANDI_DATE_NOT_ARCHIVED` with data.gov.in message; future `2027-01-02` → 400 `MANDI_DATE_AFTER_FEED`; invalid state/date/extra/duplicate params → 400 `VALIDATION_ERROR`; blank `date=` treated as latest; unauthenticated → 401; `/api/meta` `mandiEnabled: true`; `Cache-Control: no-store`; strict CSP present; no API key, `api-key=` or `api.data.gov.in` in API responses, page HTML, built JS bundle or server logs.
- Browser check of the built SPA against fixture responses (headless Chrome CDP, 1440/768/360 px + Hindi, **65/65 checks passed**): 25 cards, 25 local WebP photos, saved-days calendar gating and loading, dated partial/empty boards, 404 error card + "Show latest available", calendar keyboard/focus, zero console errors and no API key/upstream host in browser requests. Details in `docs/features/mandi-bhav.md`.
- Not live-tested before deploy: multi-day archive (only the 2027-01-01 snapshot existed), forced live data.gov.in 429/5xx/timeout, Vercel production after redeploy (covered by the production section below).

**Mandi Bhav data.gov.in migration — production redeploy and smoke (2027-01-01):**

- Environment: `DATA_GOV_API_KEY` set in Vercel Production as a Secret (unquoted 56-hex value, never printed or committed); legacy `CEDA_API_KEY` removed from Production. Fresh `vercel deploy --prod --force` (container build 195.9 s) ready at `cropveda-719twwm5k-navneet-17db.vercel.app` and aliased to `https://cropveda-ai.vercel.app`.
- Production API/security smoke (`prod-smoke-mandi.mjs`, temporary `qa.mandi.prod.*@cropveda.test` user deleted at the end): **65/65 checks passed**. `/api/health` 200; strict CSP (`default-src 'self'`, `connect-src 'self'`, no `unsafe-eval`, no inline script), HSTS/nosniff/referrer-policy present; `/privacy`, `/mandi` and `/grains/wheat.webp` (image/webp) 200; production HTML and hashed bundle `/assets/index-BcYGdVCQ.js` contain no key/upstream host; unauthenticated overview 401; `/api/meta` `mandiEnabled: true`; latest All India 200 in **575 ms** from the shared PostgreSQL snapshot (`provider: "data-gov-in"`, `source.name: "data.gov.in"`, anchor/`dataAsOf` `2027-01-01`, `availableDates: ["2027-01-01"]`, 25 priced / 0 empty / 0 unavailable, all 25 local WebP paths, `arrival: null`, no `commodityId`; wheat modal 2916.2, min 1950, max 9200); states 3/9/27/33 returned 1/11/18/3 priced items; dated anchor 200; unsaved `2025-06-15` → 404 `MANDI_DATE_NOT_ARCHIVED`; future `2027-01-02` → 400 `MANDI_DATE_AFTER_FEED`; invalid state/date/extra/duplicate params → 400 `VALIDATION_ERROR`; blank `date=` treated as latest; `Cache-Control: no-store`; no API key, `api-key=` or `api.data.gov.in` in any API response, production HTML, JS bundle or Vercel runtime logs (50 log lines checked: 48 info, no warn/error; Mandi requests logged only by path, status and response time).
- Still not live-tested after deploy: multi-day archive (only the 2027-01-01 snapshot exists so far), forced live data.gov.in 429/5xx/timeout on production, and the browser UI against the live production API (the 65/65 browser pass used a local fixture API; the production API was checked by the smoke script above).

## 8. Known limits and next steps

- **Cold start and scale-down.** Hobby containers scale down after 5 minutes idle; the first request after that pays the ~16 s Python/torch start and an empty `/tmp` artifact cache. Keep this in mind for demos; a warm container is fast.
- **Resource ceiling.** Hobby container functions use 2 GB memory / 1 vCPU and a 300 s max duration. The local sidecar working set is a few hundred MB and production ML calls took 2–11 s; large concurrent load on one instance can still queue.
- **Artifact cache is per instance.** Do not rely on `runtime/cache` persistence across requests separated by a scale-down; all durable state belongs in PostgreSQL.
- **Git auto-deploy is not connected.** The Vercel project has no linked Git repository yet; connect it with `npx --yes vercel@latest git connect` (or the dashboard) and keep the Container framework preset so pushes deploy automatically.
- **Google OAuth origin.** Add `https://cropveda-ai.vercel.app` (and any custom domain) to the Google Cloud OAuth client's Authorized JavaScript origins to enable the live Google button.
- **Container Runtime is beta.** Vercel's container runtime is in beta on all plans; re-check limits and behaviour when Vercel updates it.
