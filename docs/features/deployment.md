# Deployment on Vercel (Container Runtime)

## 1. Purpose

Run the whole CropVeda AI app (Node/Express API, built React SPA and the Python ML sidecar) on Vercel as one container, without a second host for the Python models. Live production URL: **https://cropveda-ai.vercel.app** (project `cropveda-ai`, region `dub1`).

## 2. How it works

- **One image, two processes.** A root [`Dockerfile`](../../Dockerfile) builds a multi-stage image:
  1. `web` (`node:22-bookworm-slim`): `npm ci` + `npm run build` produces `web/dist`.
  2. `node-deps` (`node:22-bookworm-slim`): `npm ci --omit=dev` for production Node modules.
  3. `runtime` (`python:3.13-slim-bookworm`): installs `ca-certificates`, `libgomp1`, `libstdc++6`, creates `/opt/venv` and runs `pip install -r ml_service/requirements.txt` (CPU-only PyTorch wheels + pinned ML/Flask/report/voice packages), copies the Node 22 binary, production node_modules, built SPA, `server/`, `backend/`, `ml_service/`, `models/`, the two runtime files of `plant-disease/`, `schema.sql` and `.env.example`. It runs as non-root user `cropveda` (uid 10001) with `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=80` and `CMD ["node", "server/src/index.js"]`.
- **Vercel preset.** [`vercel.json`](../../vercel.json) sets `"framework": "container"` and `"regions": ["dub1"]`. Vercel builds the root Dockerfile as an OCI image and routes all traffic to port 80 ([Container Runtime docs](https://vercel.com/docs/functions/runtimes/container)). `vercel.json` is the source of truth for the framework preset even if `vercel project inspect --json` shows `framework: null`.
- **Startup inside the container.** `server/src/index.js` loads env from the Vercel project, checks the database, then `ensureMlService()` spawns `python3 -u -m ml_service.server` on `127.0.0.1:5055` with `ML_INTERNAL_TOKEN`. Soil/crop/fertilizer models load at sidecar import; the leaf model loads on the first leaf scan. The Node server listens on port 80 only after the sidecar answers `/health`.
- **Shared cache directory.** `SOIL_CACHE_DIR=/tmp/cropveda-cache` is passed to both Node (`ArtifactCache`) and the spawned Flask sidecar, so generated Grad-CAM/SHAP images, `leaf.jpg` and `report.pdf` keep the existing path-containment contract. `/tmp` is per-instance and non-persistent.
- **State lives in Supabase PostgreSQL.** Users, `user_sessions` (connect-pg-simple), analyses, weather log, leaf scans and Mandi cache are in the database, so sessions and history survive container restarts and are shared across instances.
- **Graceful sidecar fallback.** If the sidecar cannot start, `server/src/index.js` logs `ML sidecar unavailable; continuing without ML services` and keeps serving the app instead of exiting. `/api/health` reports `mlService: false` and ML routes return their normal 503 errors.
- **Database connection uses the Supabase pooler.** `DATABASE_URL` points at `aws-1-eu-west-1.pooler.supabase.com:6543` (transaction pooler, user `postgres.<project-ref>`, database `postgres`) and deliberately has **no `sslmode` query parameter**. With `?sslmode=require`, `pg`/`pg-connection-string` treats it as `verify-full` and the connection fails with `self-signed certificate in certificate chain`. Without it, `db.js` `sslConfigFor()` passes `{ rejectUnauthorized: false }` and the pool connects. The direct `db.<ref>.supabase.co` host is IPv6-only and flaky on IPv4 networks.
- **Reverse proxy settings.** `TRUST_PROXY=1`, `COOKIE_SECURE=true`, `NODE_ENV=production`, `APP_ORIGIN=https://cropveda-ai.vercel.app` so `req.secure`, the `Secure` session cookie, CSRF Origin checks and IP rate limits work behind Vercel's proxy.
- **Upload cap.** Vercel Functions reject request bodies above 4.5 MB before they reach the container, so production sets `UPLOAD_MAX_BYTES=4400000` (just under 4.5 MB). The app's own 413 `PAYLOAD_TOO_LARGE` error is returned instead of a platform error for uploads between 4.4 MB and 5 MB; the default 5 MB limit stays in local development.
- **CSP/static files unchanged.** Express serves `web/dist` with Helmet CSP, HSTS and long-lived immutable asset caching; the React app calls only same-origin `/api` routes.

Container limits that matter (Vercel Hobby): 2 GB memory / 1 vCPU, 300 s function duration, 4.5 MB request body, containers scale down after 5 minutes without traffic (`SIGTERM`, 30 s grace), compressed image limit 2 GB. The built image is about 3.5 GB uncompressed and Vercel's build cache measured about 1.26 GB compressed.

## 3. Files involved

| File | Role |
|---|---|
| `Dockerfile` | Three-stage image build (web build, production Node deps, runtime with Node 22 + Python 3.13 venv + models) |
| `.dockerignore` | Excludes `.env`, `node_modules`, `web/dist`, `runtime`, `.git`, `plant-disease/last_checkpoint.pth`, tests, docs, logs from the Docker build context |
| `vercel.json` | Container framework preset and `dub1` region |
| `ml_service/requirements.txt` | Pinned CPU-only Python dependencies used by the Docker build (`--extra-index-url https://download.pytorch.org/whl/cpu`) |
| `server/src/index.js` | Continues without the ML sidecar when it cannot start (warning log); otherwise unchanged boot, graceful shutdown |
| `.gitignore` | Ignores `.vercel/` and Vercel's env files (`.env*`) |
| `server/src/config.js`, `server/src/db.js`, `server/src/services/sidecar.js` | Read Vercel env vars, TLS selection for the pooler, sidecar spawn on `127.0.0.1:5055` with `SOIL_CACHE_DIR` |
| `docs/features/deployment.md` | This document |

## 4. How to deploy

Prerequisites: Vercel CLI access to the account/team that owns the project, the production env values, and `schema.sql` already applied to the Supabase database (`npm run db:setup`).

```bash
# One-time: create and link the project, force the container preset
npx --yes vercel@latest project create cropveda-ai
npx --yes vercel@latest link --project cropveda-ai
npx --yes vercel@latest project update cropveda-ai --framework container

# Production environment variables (run once per variable; values are never committed)
npx --yes vercel@latest env add DATABASE_URL --environment production --value "<pooler URL without sslmode>"
# ...repeat for every variable in the table below

# Build the image on Vercel, deploy and alias production
npx --yes vercel@latest deploy --prod --force
```

Vercel CLI environment variables used in production (all names, no values):

| Variable | Value / note |
|---|---|
| `DATABASE_URL` | Supabase transaction pooler `postgresql://postgres.<ref>:<url-encoded-password>@aws-1-eu-west-1.pooler.supabase.com:6543/postgres` — no `sslmode` parameter |
| `SESSION_SECRET`, `ML_INTERNAL_TOKEN` | Same random secrets as local `.env` (length rules unchanged) |
| `APP_ORIGIN` | `https://cropveda-ai.vercel.app` (must exactly match the browser origin) |
| `NODE_ENV`, `TRUST_PROXY`, `COOKIE_SECURE` | `production`, `1`, `true` |
| `SOIL_CACHE_DIR` | `/tmp/cropveda-cache` |
| `UPLOAD_MAX_BYTES` | `4400000` (below Vercel's 4.5 MB body cap) |
| `ML_SERVICE_AUTOSTART`, `ML_SERVICE_URL` | `true`, `http://127.0.0.1:5055` (defaults; explicit here) |
| `SARVAM_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_WEATHER_API_KEY`, `GOOGLE_CLIENT_ID`, `CEDA_API_KEY` | Optional feature keys (same meaning as `.env.example`; `GEMINI_API_KEY` is the canonical name for the local `Gemini_API_Key`) |

Check a deployment: `npx --yes vercel@latest inspect <deployment-url> --json`, `npx --yes vercel@latest logs --deployment <deployment-url>`, or `curl https://cropveda-ai.vercel.app/api/health`.

### Local container test

```bash
docker build -t cropveda-ai:local .
# .env.prod-local: local .env values with pooler DATABASE_URL (no sslmode),
# PORT=8080, HOST=0.0.0.0, APP_ORIGIN=http://localhost:8080,
# COOKIE_SECURE=false, TRUST_PROXY=0, SOIL_CACHE_DIR=/tmp/cropveda-cache,
# ML_SERVICE_AUTOSTART=true, ML_SERVICE_URL=http://127.0.0.1:5055
docker run --rm --name cropveda-test --env-file .env.prod-local -p 8080:8080 cropveda-ai:local
```

`/api/health` returned `{"ok":true,"database":true,"mlService":true}` in this setup.

## 5. Configuration notes

- Local development is unchanged: `npm run build && npm start` uses `DATABASE_URL` from `.env`, binds `127.0.0.1:4000`, writes artifacts to `runtime/cache` and spawns the sidecar from the local Python.
- `npm run build` still writes `web/dist`; the Docker build runs the same Vite build and copies it to `/app/web/dist`.
- `ml_service/requirements.txt` is also the pinned reference for manual installs (`pip install -r ml_service/requirements.txt`).
- The bucket of build context excluded by `.dockerignore` keeps `.env` out of the image, so secrets come only from Vercel project env.

## 6. Errors and edge cases

- **`FUNCTION_INVOCATION_FAILED` with `self-signed certificate in certificate chain`** — `DATABASE_URL` contained `sslmode=require`. Remove the query parameter from the pooler URL and redeploy (env changes require a new deployment).
- **Env var changes do not apply to existing deployments** — run `vercel deploy --prod --force` after editing env vars.
- **First request after idle is slow** — containers scale down after 5 minutes without traffic. In the first production start the logs showed: artifact cache ready, sidecar spawn, sidecar ready 15.6 s later, server listening (~16 s cold start). Subsequent requests were 0.2–1.5 s (ML calls 2–11 s).
- **Temporary artifacts are lost on scale-down/restart** — `/tmp/cropveda-cache` is not shared. Grad-CAM/SHAP images, cached leaf photos and generated `report.pdf` return the normal expired/404 state until regenerated; predictions, explanations, history and voice still work because they are in PostgreSQL or recomputed.
- **Sidecar missing or slow** — Node still starts after the 180 s startup timeout (`ML_STARTUP_TIMEOUT_MS`) and logs a warning; ML endpoints return 503. Check `/app/runtime/logs/ml-service.log` inside the container (not exposed publicly) or the Vercel runtime logs.
- **Uploads between 4.4 MB and 5 MB** — rejected by the app with 413 `PAYLOAD_TOO_LARGE` because of `UPLOAD_MAX_BYTES=4400000`; larger bodies are rejected by the Vercel platform before reaching the app.
- **`www.cropvedaai.com` / custom domains** — not attached to the project. If a custom domain is added, update `APP_ORIGIN` to that exact origin and redeploy, and add the same origin to Google OAuth Authorized JavaScript origins.
- **Google Sign-In returns 403 "The given origin is not allowed for the given client ID."** — the Vercel origin must be added to the Google Cloud OAuth client's Authorized JavaScript origins (`https://cropveda-ai.vercel.app`). The button is rendered because `GOOGLE_CLIENT_ID` is configured; email/password auth is unaffected.
- **Deployment protection** — the project has `ssoProtection.deploymentType: "all_except_custom_domains"` in its settings, but production requests to `https://cropveda-ai.vercel.app` (including browser-like `Accept: text/html` navigations) were served the app directly in verification. If a login wall ever appears, turn off Vercel Authentication / Deployment Protection for the project or use a custom domain.

## 7. Tests and verification

Verified on 2026-12-31 against `https://cropveda-ai.vercel.app` (deployment `dpl_E3GriGRVEoKZaRn4VF4kvLygzZ3Z`, region `dub1`, memory 2048 MB, timeout 300 s, runtime `container`):

| Check | Result |
|---|---|
| `GET /api/health` | 200 `{"ok":true,"database":true,"mlService":true}` |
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
| `GET /api/mandi/overview?state=27` | 200 in 2.2 s; `configured:true`, 18 items returned from PostgreSQL/CEDA cache |
| Local Docker image (`cropveda-ai:local`, port 8080) | Same full flow (including plant scan and voice) passed; `/api/health` `{ok:true,database:true,mlService:true}`; SPA fallback `/login`, `/fertilizer` returned app HTML |
| Build cache | compressed build cache ~1.26 GB; image contains Node 22, Python 3.13 venv and model files for soil/crop/fertilizer/leaf disease |

Temporary QA accounts (`qa.*@example.com`) created during verification were deleted from PostgreSQL and their analyses/scans removed by cascade; no secrets were written to docs or git.

Not verified live: Google Sign-In (needs the Vercel origin in Google Cloud OAuth origins), browser camera capture on the Vercel HTTPS origin (HTTPS satisfies `getUserMedia`; local browser verification is in `docs/REQUIREMENTS.md`), and sidecar-unavailable fallback on Vercel itself (the container ran the sidecar successfully; the fallback is in `server/src/index.js`).

Automated checks after the deployment changes (2026-12-31): `npm run lint` clean, `npm run build` succeeds (pre-existing >500 kB chunk warning only), `node web/scripts/check-i18n.mjs` reports 1,227 keys / 828 literal `t()` calls across 45 files, focused non-DB Node tests 100/100 pass.

## 8. Known limits and next steps

- **Cold start and scale-down.** Hobby containers scale down after 5 minutes idle; the first request after that pays the ~16 s Python/torch start and an empty `/tmp` artifact cache. Keep this in mind for demos; a warm container is fast.
- **Resource ceiling.** Hobby container functions use 2 GB memory / 1 vCPU and a 300 s max duration. The local sidecar working set is a few hundred MB and production ML calls took 2–11 s; large concurrent load on one instance can still queue.
- **Artifact cache is per instance.** Do not rely on `runtime/cache` persistence across requests separated by a scale-down; all durable state belongs in PostgreSQL.
- **Git auto-deploy is not connected.** The Vercel project has no linked Git repository yet; connect it with `npx --yes vercel@latest git connect` (or the dashboard) and keep the Container framework preset so pushes deploy automatically.
- **Google OAuth origin.** Add `https://cropveda-ai.vercel.app` (and any custom domain) to the Google Cloud OAuth client's Authorized JavaScript origins to enable the live Google button.
- **Container Runtime is beta.** Vercel's container runtime is in beta on all plans; re-check limits and behaviour when Vercel updates it.
