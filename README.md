# CropVeda AI v2

CropVeda AI is a soil advisory web app for farmers and field advisers. A signed-in user uploads a soil photo, enters agronomic readings for their field, and gets a soil type, crop recommendations, a fertilizer recommendation with a deficiency check, and a plain-language explanation for each step. They can also photograph a single crop leaf to get a plant disease detection with a practical guide and an AI crop care guide covering likely harm, remedies, medicine options and safe use. Results are saved per user so a farmer can reopen or compare past analyses and leaf scans. A **Mandi Bhav** page shows data.gov.in (Agmarknet) wholesale prices for 25 anaaj (cereals, pulses, oilseeds), each with a local photo, an estimate-only sale basket and a date calendar for the latest feed day and saved past days.

CropVeda AI v2 is a Node.js + React application that reuses the existing trained Python models through a local Flask sidecar. The original Flask app and its static frontend were removed in the cleanup; `backend/` now holds only the Python modules the sidecar imports (models, Grad-CAM/SHAP helpers, PDF report generator, Sarvam voice helper).

## Features

- **Accounts** — email + password (Argon2id) or optional Google Sign-In. Google sign-in never auto-links an existing password account; sign in with your password and link Google from Settings. Server-side sessions in PostgreSQL, 30-day rolling cookie, sign out. Settings adds password change (signs out other devices), Google link/unlink (Google cannot be removed while it is the only sign-in method), a JSON **Download my data** export, and permanent account deletion (type `DELETE` + current password; removes analyses, leaf scans, weather history and cached files). Public bilingual privacy notice at `/privacy`. No Farm ID.
- **Farmer profile** — name, farm name, location and preferred language are saved once in Settings and reused in reports and prefill.
- **Soil Health Type** (`/soil`) — upload or camera-capture a photo; predicted soil type, confidence, class probabilities, Grad-CAM heatmap with a compare slider, and an AI explanation.
- **Crop Recommendation** (`/crop`) — N, P, K, temperature, humidity, pH and rainfall give the top 5 crops ranked by model probability, with an AI explanation.
- **Fertilizer & Deficiency Check** (`/fertilizer`) — 19 inputs give the recommended fertilizer, confidence, top SHAP features and chart, a seven-parameter deficiency check with a 0–100 health score, and an AI explanation.
- **Plant Disease Detection** (`/plant-disease`) — take a photo with the device camera or upload/drop one leaf photo (JPG/PNG/WebP, max 5 MB). The bundled EfficientNet-B2 model (`plant-disease/`, 76 classes across 18 crops) predicts the crop, condition or healthy status, confidence and top 5 matches. The result shows the cached leaf photo with its expiry countdown, a bundled plain-language guide (symptoms, spread, management steps, local-officer note) and an automatically generated **AI crop care guide**: what the leaf shows and the harm if ignored, how it spreads, immediate remedies, medicine and how to use it (active ingredients only, no brand names or numeric doses), medicine cards with purpose, how-to-use and safety, and before-you-act steps. When no AI provider is available, a five-section rules guide (no medicine names, officer + label guidance) is used, with **Regenerate guide** to retry. Scans are saved per user with a recent list, reopen and delete; the photo itself is never stored in the database.
- **AI explanations on every page** — provider chain with automatic failover: any OpenAI-compatible endpoint (`LLM_*`), Groq (`openai/gpt-oss-120b`), Google Gemini (`gemini-2.5-flash` via its OpenAI-compatible endpoint) and Sarvam (`sarvam-105b`), with a deterministic agronomy-rules fallback when no provider is configured or all fail. Every note is generated in **English and Hindi together** (`translations.hi`, validated and required on each response; rules fallbacks always include it), and each AI panel has a **Read in both languages** button that shows Hindi and English one after the other. A cached explanation/guide is stored per stage/scan, and **Rewrite note** / **Regenerate guide** retries. See [docs/features/i18n.md](docs/features/i18n.md).
- **Hindi/English interface** — the whole app switches instantly between English and हिंदी from an EN/हिं toggle on the landing page, Login/Signup, the app shell (desktop sidebar, mobile bar, drawer) and Settings. First visit follows the browser language; a profile language is adopted when no explicit choice is stored. Dates, numbers, weather labels, advisories, Mandi Bhav catalogue/notices, validation errors and status messages are all translated in-house (no new dependency, no CDN, strict CSP unchanged). The separate 11-language **Voice and report language** setting keeps powering voice summaries and PDF reports.
- **Farm weather** (`/weather`) — powered by Google Maps Platform Weather API v1 with the key kept on the server: current conditions, today's summary with sunrise/sunset, 24-hour hourly forecast + chart, 10-day daily forecast, 24-hour rain outlook, official public alerts where available, prioritised farmer advisories (rain, spray window, irrigation, heat/cold stress, UV, thunderstorm, strong wind, fungal risk, harvest/drying window, low visibility), past 24 hours of hourly history + stats, a saved daily weather log (latest 14 days, upserted in `weather_daily_history`), an AI/rules weather field note, and a compact weather card on the Overview.
- **Mandi Bhav — anaaj price board** (`/mandi`) — latest available data.gov.in (Current Daily Price of Various Commodities from Various Markets (Mandi); Agmarknet, Ministry of Agriculture and Farmers Welfare) wholesale rates for 25 anaaj across cereals & millets (10), pulses (9) and oilseeds (6), each with a self-hosted grain photo (credits on the page), English and Hindi/local names, category tabs and search, and All India or 36 state/UT filters. A compact **date calendar** beside the state picker enables the latest feed day and past days already saved on the board (data.gov.in publishes only the current day's prices, so unsaved days are disabled and explained with a hint) and loads a saved day's snapshot straight from the server cache, with a **Show latest available** reset. Each priced card shows the modal rate per quintal (100 kg), min–max range and rate date (no arrival quantity). A snapshot banner always states the data-as-of date and how many days before today it is, so old prices are never labelled as today's rates. An e-commerce-style **Sale basket** (sticky side panel on desktop, fixed bar + bottom sheet on mobile) adds any priced item in quintals (steppers or typed 1–10,000), keeps lines in `localStorage` (ids + quintals only), computes line values and estimated total from server prices, and is clearly labelled estimate-only (no order, payment or trader contact). The server caches the full daily feed in PostgreSQL (`mandi_price_cache`) — meta for 6 hours and one saved day snapshot per feed day for 30 days — refreshes in one background job per TTL, lists saved days as `availableDates`, serves stale saved rates with a clear notice on 429/key rejection/outage, and exposes setup/error states safely (including 404 `MANDI_DATE_NOT_ARCHIVED` for unsaved past days and 400 `MANDI_DATE_AFTER_FEED` for future dates). Entry points: sidebar **Mandi Bhav**, Overview `mandi-peek` card.
- **Public home page** (`/`) — a signed-out visitor sees what CropVeda AI does before signing in, with feature summaries and clear **Sign in** / **Create account** actions. A signed-in visitor still lands on the authenticated field desk. `/signup` opens the existing registration form directly.
- **PDF report & voice summary** — on a completed test, a PDF from the existing ReportLab generator and a spoken summary from server-composed text (Sarvam translate + TTS) in 11 Indian languages.
- **Runtime-only images** — uploaded soil and leaf photos, Grad-CAM and SHAP charts live only in `runtime/cache/analyses/<id>/` (`soil.jpg`, `leaf.jpg`, `gradcam.jpg`, `shap.png`, `report.pdf`) with a 30-minute sliding TTL. Nothing image-related is written to the database; cache is wiped on server restart.
- **History** — paginated own analyses newest first, reopen any step, delete with confirmation; the History page also links to saved leaf scans.
- **Security** — parameterised SQL over a least-privilege PostgreSQL role (`cropveda_app`: no DDL, no `BYPASSRLS`, statement timeout), verified TLS for remote databases with `DATABASE_CA_CERT`, strict Zod validation, Helmet CSP, session-bound CSRF plus a stateless signed anonymous CSRF token (no session row for signed-out visitors) and Origin checks, rate limits, persistent daily feature budgets and a CPU concurrency gate, Sharp-normalised uploads with pixel limits, PIL image-safety guards, owner-only artifact and leaf-photo routes, generic error messages, model checksum verification, pinned base images and Python packages, and no hardcoded secrets. See [docs/SECURITY.md](docs/SECURITY.md).

## Tech stack

| Layer | Technology |
|---|---|
| Web API | Node.js 22, Express 5 (ESM) |
| Database | PostgreSQL (Supabase; PG 14+), `pg` with parameterised SQL and JSONB |
| Sessions | `express-session` + `connect-pg-simple` (`user_sessions`) |
| Passwords / Google | `@node-rs/argon2` (Argon2id), `google-auth-library` |
| Uploads | `multer` memory storage + `sharp` (decode, rotate, resize ≤ 1024 px, JPEG) |
| Validation / security | `zod`, `helmet`, `express-rate-limit`, custom CSRF middleware, `pino` logging |
| Frontend | React 19, Vite 8, React Router 7, plain CSS design tokens, self-hosted Fontsource fonts (Fraunces, Instrument Sans, JetBrains Mono), `lucide-react` |
| ML sidecar | Python 3.13, Flask, existing PyTorch ResNet18 / scikit-learn / XGBoost / SHAP / Grad-CAM / ReportLab / Sarvam SDK code, plus `timm` EfficientNet-B2 for leaf disease detection |
| AI explanations | OpenAI-compatible `LLM_*` → Groq `openai/gpt-oss-120b` → Gemini `gemini-2.5-flash` (OpenAI-compatible) → Sarvam `sarvam-105b`, automatic failover, rules fallback |
| Weather | Google Maps Platform Weather API v1 (server-side key, in-memory TTL caches), Open-Meteo geocoder for town search, deterministic advisories, PostgreSQL daily log |
| Mandi Bhav | data.gov.in resource API (server-side key in query string, redacted from logs/errors), PostgreSQL shared snapshot cache (`dgov:` meta TTL 6 h; one saved day row per feed day for 30 days), single-flight paginated full-feed refresh, saved-days calendar, local WebP grain photos, `localStorage` sale basket |
| Tests | `node --test` + `supertest` + `node:assert` (172 Node tests), pytest suite for the retained Python modules and security hardening (28 tests) |

## Architecture

CropVeda AI v2 is a **single-container web application**: a React SPA talks to one Node.js API on the same origin, and the API serves the SPA, orchestrates a local Python ML sidecar, stores durable state in PostgreSQL and calls external data and AI providers with server-side keys. The seven diagrams below walk from system context to delivery; deeper implementation notes are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

- **One origin in production.** Vercel Container Runtime (`dub1`, 1 vCPU / 2 GB) runs Node 22 and the Python 3.13 sidecar together; locally the same pieces run as separate processes.
- **Durable and ephemeral state are separate.** PostgreSQL holds the seven tables; uploaded photos, Grad-CAM/SHAP charts and PDF reports live in a per-instance runtime cache with a 30-minute sliding TTL.
- **Secrets stay server-side.** The browser reaches only the app's own origin under strict CSP; weather, Mandi Bhav, AI and Google token keys are used only by Node.

### 1. System context and containers

```mermaid
flowchart TB
    subgraph Client["Browser"]
        Spa("React 19 SPA · Vite<br/>English + Hindi UI<br/>local fonts · no CDN<br/>localStorage: locale,<br/>notes, sale basket")
    end

    subgraph Container["Vercel Container · dub1"]
        Api("Node 22 · Express 5<br/>/api · sessions · CSRF<br/>Zod validation<br/>serves web/dist + /privacy")
        Sidecar("Python 3.13 · Flask sidecar<br/>127.0.0.1:5055<br/>shared-secret header")
        Models("Model artifacts<br/>ResNet18 · crop sklearn<br/>XGBoost · EfficientNet-B2<br/>ReportLab PDF")
        Cache[("Runtime cache<br/>30 min sliding TTL<br/>Grad-CAM · SHAP<br/>leaf photo · PDF")]
        Sidecar --> Models
        Sidecar -->|"writes charts · PDF"| Cache
        Api -->|"HTTP loopback"| Sidecar
        Api -->|"write uploads"| Cache
    end

    subgraph Deps["Data & outbound services"]
        Pg[("Supabase PostgreSQL<br/>pooler :6543 · TLS + CA<br/>role cropveda_app<br/>7 tables · JSONB results")]
        Ext("Server-side APIs<br/>Google Weather v1<br/>Open-Meteo geocoder<br/>data.gov.in · Agmarknet<br/>AI: LLM → Groq → Gemini<br/>Sarvam → rules fallback<br/>Google ID token verify")
    end

    Spa -->|"HTTPS · session cookie · CSRF token"| Api
    Api -->|"pg · parameterised SQL"| Pg
    Api -->|"weather · mandi · AI chain"| Ext
    Cache ~~~ Pg
    Cache ~~~ Ext

    classDef client fill:#fbf6ec,stroke:#b9a98c,color:#1f2b23
    classDef api fill:#234d36,stroke:#173524,color:#ffffff
    classDef storage fill:#e5eef4,stroke:#34596e,color:#17313f
    classDef ml fill:#f8e6dc,stroke:#a64b2a,color:#6c2c14
    classDef external fill:#f7ebd4,stroke:#9a6219,color:#5f3b0d
    classDef cache fill:#fffdf8,stroke:#9a6219,color:#5f3b0d
    class Spa client
    class Api api
    class Pg storage
    class Cache cache
    class Sidecar,Models ml
    class Ext external
    style Cache stroke-dasharray: 5 4
    style Client fill:#fbf6ec,stroke:#c9bda8,color:#3c4a40
    style Container fill:#f4efe3,stroke:#9fb6a4,color:#234d36
    style Deps fill:#f9f3e6,stroke:#dcc8a1,color:#6f4510
    linkStyle 0,1,2,3,4,5,6 stroke:#5d6f62,stroke-width:1.5px
```

**Figure 1 — System context and containers.** Development runs three processes (Node `4000`, Vite `5173`, Flask `5055`); production packages the built SPA, Node API and sidecar into one container, with Vercel routing public traffic to port 80. PostgreSQL is the only durable store; model weights are bundled artifacts in the image.

### 2. Request and security pipeline

```mermaid
flowchart LR
    S1("1 · Transport &amp; session<br/>pino-http · request ID<br/>Helmet: strict CSP · HSTS<br/>Permissions-Policy: camera<br/>JSON / form ≤ 100 kB<br/>PostgreSQL session store<br/>HttpOnly · SameSite=Lax<br/>rolling idle + 30-day max")

    S2("2 · Guards &amp; validation<br/>rate limiters<br/>CSRF token + Origin guard<br/>stateless anonymous CSRF<br/>requireAuth · Zod schemas<br/>per-user limiter · budgets<br/>concurrency gate · 503")

    S3("3 · Routers &amp; services<br/>auth · /api/me<br/>analyses · plant disease<br/>weather · mandi<br/>PostgreSQL · ML sidecar<br/>runtime cache · AI chain<br/>upstream APIs · server keys")

    S4("4 · Response &amp; errors<br/>curated error codes<br/>generic 5xx · requestId<br/>validation 400 + fields<br/>no-store on private data<br/>artifacts &amp; cache")

    S1 --> S2 --> S3 --> S4

    classDef edge fill:#e5eef4,stroke:#34596e,color:#17313f
    classDef guard fill:#f7ebd4,stroke:#9a6219,color:#5f3b0d
    classDef api fill:#234d36,stroke:#173524,color:#ffffff
    classDef err fill:#f8e6dc,stroke:#a64b2a,color:#6c2c14
    class S1 edge
    class S2 guard
    class S3 api
    class S4 err
```

**Figure 2 — Express request pipeline.** Every request follows this order in `server/src/app.js`: transport hardening and PostgreSQL-backed sessions, guards and validation (CSRF/Origin, authentication, per-user and route limits, daily budgets and the concurrency gate), service routers, then curated error responses. Body limits are enforced before any business logic.

### 3. Soil analysis, crop, fertilizer and report flow

```mermaid
flowchart LR
    S1("1 · Soil health type<br/>POST /api/analyses<br/>photo · Sharp normalise<br/>EXIF stripped · ≤ 1024 px<br/>soil.jpg in runtime cache<br/>/soil · ResNet18<br/>Grad-CAM heatmap<br/>AI note · English + Hindi<br/>analyses draft row")

    S2("2 · Crop recommendation<br/>POST /:id/crop · 7 inputs<br/>/crop · sklearn model<br/>top 5 crops<br/>AI note · English + Hindi<br/>saves crop inputs prefill<br/>resets fertilizer stage")

    S3("3 · Fertilizer &amp; deficiency<br/>POST /:id/fertilizer<br/>19 inputs · XGBoost + SHAP<br/>7-parameter health score<br/>AI note · English + Hindi<br/>status = complete")

    S4("4 · Report &amp; voice<br/>POST /:id/report<br/>ReportLab PDF<br/>POST /:id/voice · Sarvam<br/>11 Indian languages<br/>artifacts expire after<br/>30 min sliding TTL")

    S1 --> S2 --> S3 --> S4

    classDef s1 fill:#f8e6dc,stroke:#a64b2a,color:#6c2c14
    classDef s2 fill:#f7ebd4,stroke:#9a6219,color:#5f3b0d
    classDef s3 fill:#234d36,stroke:#173524,color:#ffffff
    classDef s4 fill:#e5eef4,stroke:#34596e,color:#17313f
    class S1 s1
    class S2 s2
    class S3 s3
    class S4 s4
```

**Figure 3 — Three-step analysis plus report and voice.** The three stages update one `analyses` row (draft → crop → fertilizer complete), each calling the sidecar for prediction/explainability and the AI chain (or rules fallback) for an English + Hindi note. Report and voice requests run through the same sidecar; generated reports share the runtime cache's 30-minute sliding TTL.

### 4. Plant disease flow

```mermaid
flowchart LR
    S1("1 · Capture &amp; normalise<br/>camera or file upload<br/>JPG · PNG · WebP ≤ 5 MB<br/>Sharp: strip metadata<br/>≤ 1024 px JPEG q88<br/>leaf.jpg in runtime cache")

    S2("2 · Leaf classification<br/>POST /plant-disease<br/>EfficientNet-B2 (lazy load)<br/>76 classes · 18 crops<br/>top-5 probabilities<br/>bundled guide lookup")

    S3("3 · AI crop care guide<br/>5 sections · EN + Hindi<br/>active-ingredient cards<br/>no brands or doses<br/>rules fallback names<br/>no medicine")

    S4("4 · Save &amp; serve<br/>plant_disease_scans row<br/>photo stays in cache only<br/>30 min TTL · countdown<br/>regenerate guide<br/>delete scan")

    S1 --> S2 --> S3 --> S4

    classDef s1 fill:#f8e6dc,stroke:#a64b2a,color:#6c2c14
    classDef s2 fill:#e6efe4,stroke:#3f6b4f,color:#1d3c2a
    classDef s3 fill:#234d36,stroke:#173524,color:#ffffff
    classDef s4 fill:#e5eef4,stroke:#34596e,color:#17313f
    class S1 s1
    class S2 s2
    class S3 s3
    class S4 s4
```

**Figure 4 — Leaf scan to crop care guide.** A leaf photo is normalised, classified by the lazily loaded EfficientNet-B2 model (76 classes across 18 crops), paired with a bundled guide and an AI crop care guide (rules fallback when providers are down), and saved as a scan row. The photo is never stored in PostgreSQL and expires from the runtime cache after 30 minutes.

### 5. Mandi Bhav refresh and saved-day archive

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser · Mandi Bhav
    participant A as Express API
    participant P as PostgreSQL
    participant G as data.gov.in

    B->>A: GET /api/mandi/overview<br/>?state=&date=
    A->>A: auth · limiter<br/>budget · Zod
    A->>P: read meta<br/>+ saved day rows
    alt saved past day is fresh
        P-->>A: day snapshot
        A-->>B: dated overview<br/>no upstream wait
    else latest board or missing snapshot
        A->>A: single-flight refresh<br/>wait ≤ 1.5 s
        loop pages 1..N · limit 1000 · max 40
            A->>G: fetch page<br/>api-key + offset
            G-->>A: records<br/>DD/MM/YYYY prices
        end
        A->>A: aggregate state + All India<br/>anchor = newest date
        A->>P: upsert day:<anchor><br/>+ meta
        A-->>B: overview snapshot
    end
    A-->>B: no-store JSON<br/>items · availableDates
    Note over A,G: key redacted · 60 s cooldown after failure<br/>429: Retry-After ≤ 1 h · stale snapshot notice
```

**Figure 5 — Mandi Bhav refresh and saved-day archive.** Fresh saved past days are served from PostgreSQL with no upstream call. The latest board — or a day whose snapshot is missing — joins a single-flight paginated refresh of the data.gov.in resource (1,000 records per page, up to 40 pages / 40,000 records) and waits at most ~1.5 s; if the refresh is still running, the page polls every 3 s. The result is aggregated per state and All India, anchored to the feed's newest date and upserted beside the 6-hour meta. Failures cool down for 60 s, HTTP 429 honours `Retry-After` up to 1 hour, stale saved snapshots are served with a notice, and the API key is redacted from logs and errors. Setup and error states are documented in [docs/features/mandi-bhav.md](docs/features/mandi-bhav.md).

### 6. PostgreSQL data model

```mermaid
flowchart TB
    subgraph Owned["User-owned data"]
        Users[("users<br/>id PK · email UK<br/>google_sub UK<br/>password_hash · full_name<br/>preferred_language<br/>farm_context JSONB")]
        Analyses[("analyses<br/>id PK · user_id FK<br/>status · health_score<br/>soil_result JSONB<br/>crop_result JSONB<br/>fertilizer_result JSONB")]
        Scans[("plant_disease_scans<br/>id PK · user_id FK<br/>label · confidence<br/>explanation JSONB")]
        Weather[("weather_daily_history<br/>id PK · user_id FK<br/>location_key<br/>observed_date<br/>min / max temperature")]
        Users -->|"1 : N · cascade"| Analyses
        Users -->|"1 : N · cascade"| Scans
        Users -->|"1 : N · cascade"| Weather
    end

    subgraph Shared["Shared infrastructure"]
        Sessions[("user_sessions<br/>sid PK · sess JSON · expire")]
        Mandi[("mandi_price_cache<br/>cache_key PK<br/>payload JSONB<br/>fetched_at · expires_at")]
        Usage[("usage_counters<br/>bucket + day PK · count")]
    end

    Analyses ~~~ Sessions
    Scans ~~~ Mandi
    Weather ~~~ Usage

    classDef storage fill:#e5eef4,stroke:#34596e,color:#17313f
    classDef cache fill:#fffdf8,stroke:#9a6219,color:#5f3b0d
    classDef counter fill:#f7ebd4,stroke:#9a6219,color:#5f3b0d
    class Users,Analyses,Scans,Weather,Sessions storage
    class Mandi cache
    class Usage counter
    style Mandi stroke-dasharray: 5 4
    style Owned fill:#f4f7fa,stroke:#b9cbd8,color:#213d4c
    style Shared fill:#f9f3e6,stroke:#dcc8a1,color:#6f4510
    linkStyle 0,1,2 stroke:#5d6f62,stroke-width:1.5px
```

**Figure 6 — PostgreSQL data model (key columns).** Seven tables: `users` plus three user-scoped tables with cascading foreign keys (`analyses`, `plant_disease_scans`, `weather_daily_history`), and three shared infrastructure tables (`user_sessions`, `mandi_price_cache`, `usage_counters`). See [docs/DATABASE.md](docs/DATABASE.md) for full columns, indexes and the least-privilege role.

### 7. Build, deploy and runtime

```mermaid
flowchart LR
    S1("1 · Source &amp; CI<br/>GitHub main<br/>Actions: lint · i18n<br/>Vite build · npm audit<br/>pytest · 28 tests")

    S2("2 · Dockerfile image<br/>Stage 1 · Vite build<br/>Stage 2 · prod npm deps<br/>Stage 3 · Python 3.13<br/>Node 22 binary + venv<br/>CPU PyTorch · models<br/>non-root · port 80")

    S3("3 · Vercel Container<br/>manual deploy --prod<br/>region dub1<br/>Node API + sidecar<br/>1 vCPU / 2 GB · 300 s cap<br/>scale to zero after 5 min<br/>cold start ~15–20 s")

    S4("4 · Data &amp; config<br/>Supabase pooler :6543<br/>TLS + CA · cropveda_app<br/>/tmp/cropveda-cache<br/>per-instance artifacts<br/>env vars + secrets")

    S1 --> S2 --> S3 --> S4

    classDef s1 fill:#e5eef4,stroke:#34596e,color:#17313f
    classDef s2 fill:#f8e6dc,stroke:#a64b2a,color:#6c2c14
    classDef s3 fill:#234d36,stroke:#173524,color:#ffffff
    classDef s4 fill:#f7ebd4,stroke:#9a6219,color:#5f3b0d
    class S1 s1
    class S2 s2
    class S3 s3
    class S4 s4
```

**Figure 7 — Build, deploy and runtime.** GitHub Actions runs lint, i18n check, frontend build, production dependency audit, pytest (28 tests), and tracked-env and model-manifest checks. Production deployment is manual (`npx --yes vercel@latest deploy --prod --force`): Vercel builds the three-stage Dockerfile and runs it as one container in `dub1` (1 vCPU, 2 GB, 300 s request cap, scale to zero after 5 minutes idle, ~15–20 s cold start). Secrets and database settings are injected at runtime; runtime artifacts stay in `/tmp/cropveda-cache` per instance. Environment variables, limits and verification notes are in [docs/features/deployment.md](docs/features/deployment.md).

## Documentation map

| Document | What it covers |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, folder map, startup order, request flows, runtime cache, security, extension guide |
| [docs/API.md](docs/API.md) | Every v2 route: auth, CSRF, request fields, responses, errors |
| [docs/DATABASE.md](docs/DATABASE.md) | `users`, `user_sessions`, `analyses`, `weather_daily_history`, `plant_disease_scans`, `mandi_price_cache`, `usage_counters` tables, least-privilege role, TLS, setup, queries |
| [docs/SECURITY.md](docs/SECURITY.md) | Security audit remediation record: findings F-01..F-11, controls, mitigations and residual risks |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Accepted requirements and verification results |
| [docs/features/i18n.md](docs/features/i18n.md) | App-wide Hindi/English i18n, dictionaries, EN/हिं toggle, server-message mapping, bilingual AI explanation contract and "Read in both languages" button |
| [docs/features/mandi-bhav.md](docs/features/mandi-bhav.md) | data.gov.in setup, single-flight full-feed refresh and saved-day cache, 25-item catalog and photos, price board, saved-days calendar, basket estimate, page states |
| [docs/features/public-home.md](docs/features/public-home.md) | Signed-out landing page, feature overview, sign-in and create-account entry points |
| [docs/features/plant-disease.md](docs/features/plant-disease.md) | Leaf model, 18-crop coverage, camera/upload flow, bundled guide, AI crop care guide and medicine cards, photo cache expiry, page |
| [docs/features/weather.md](docs/features/weather.md) | Google Weather setup, farm advisories, history, daily log, AI field note and Weather page |
| [docs/features/soil-analysis.md](docs/features/soil-analysis.md) | Photo upload, soil prediction, Grad-CAM, three-step analysis flow |
| [docs/features/soil-health-scoring.md](docs/features/soil-health-scoring.md) | Scoring thresholds, deficiencies, recommendations |
| [docs/features/explainability.md](docs/features/explainability.md) | Grad-CAM and SHAP in v2, AI explanation service and rules fallback |
| [docs/features/soil-health-report.md](docs/features/soil-health-report.md) | PDF report endpoint and generator |
| [docs/features/voice-report.md](docs/features/voice-report.md) | Server-composed voice summary via Sarvam |
| [docs/features/history.md](docs/features/history.md) | History page, reopen and delete, artifact expiry |
| [docs/features/deployment.md](docs/features/deployment.md) | Vercel Container Runtime deployment: Dockerfile, env vars, Supabase pooler URL, limits, verification |
| [CHANGELOG.md](CHANGELOG.md) | Changes made to this repo |

## Quick start

### 1. Prerequisites

- Node.js 20.11+ (verified on Node 22.14).
- Python 3.13 with the packages listed below (needed for the ML sidecar and pytest).
- PostgreSQL 14+ (verified against Supabase PostgreSQL 17).
- Optional: `GROQ_API_KEY` / `GEMINI_API_KEY` (alias `Gemini_API_Key`) / `LLM_API_KEY` / `SARVAM_API_KEY` for AI explanations, the AI crop care guide and voice summaries (Sarvam is also used for voice); `GOOGLE_CLIENT_ID` for Google Sign-In; `GOOGLE_WEATHER_API_KEY` (Google Maps Platform Weather API) for the farm weather dashboard; `DATA_GOV_API_KEY` for Mandi Bhav (data.gov.in daily mandi prices; legacy `CEDA_API_KEY` still works as a fallback with a startup warning). Everything else works without them (AI falls back to agronomy rules; the Weather and Mandi Bhav pages show setup steps until their keys are configured).

### 2. Install dependencies

```bash
npm install
pip install Flask numpy torch torchvision timm scikit-learn joblib xgboost shap matplotlib Pillow grad-cam reportlab sarvamai python-dotenv pytest pytest-cov
```

The command above is the verified set (torch 2.12.1 + torchvision 0.27.1, timm 1.0.32, etc.). It covers the sidecar (`ml_service/`), the retained modules under `backend/`, and `pytest`; legacy Flask/DB packages (Flask-Cors, SQLAlchemy, psycopg2-binary, OpenCV) are no longer required. `timm` is only needed for leaf scans: without it (or without the files in `plant-disease/`) the rest of the app still works and `POST /api/plant-disease` returns 503 `PLANT_MODEL_UNAVAILABLE`.

### 3. Configure environment

Copy `.env.example` to `.env` in the project root and fill it in. Never commit `.env` or paste its values into docs, issues or chat.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string for the least-privilege app role (see `docs/DATABASE.md`). Remote hosts use verified TLS; `sslmode=disable/allow/prefer` are rejected in production |
| `DATABASE_CA_CERT` | Production remote DB | PEM CA certificate used to verify the database server (single-line with literal `\n` accepted). Required in production for a remote database |
| `ADMIN_DATABASE_URL` | `db:setup` only | Owner/admin connection string used by `npm run db:setup` for DDL and role setup; the running app never uses it |
| `SESSION_SECRET` | Yes | Cookie/CSRF signing secret, at least 32 characters |
| `ML_INTERNAL_TOKEN` | Yes | Shared secret between the Node server and the Python sidecar, at least 16 characters |
| `PORT`, `HOST` | No | Node server address (defaults `127.0.0.1:4000`) |
| `NODE_ENV`, `APP_ORIGIN`, `TRUST_PROXY`, `LOG_LEVEL` | No | Runtime mode, public origin for CSRF checks, proxy hops, log level |
| `COOKIE_SECURE` | No | `true` only behind HTTPS (defaults to `true` when `NODE_ENV=production`) |
| `ARTIFACT_TTL_MINUTES`, `ARTIFACT_CLEANUP_INTERVAL_SECONDS`, `UPLOAD_MAX_BYTES` | No | Runtime cache TTL (default 30 min), cleanup period, upload limit (default 5 MB) |
| `ML_SERVICE_AUTOSTART`, `ML_SERVICE_HOST`, `ML_SERVICE_PORT`, `ML_SERVICE_URL`, `PYTHON_BIN`, `ML_TORCH_THREADS` | No | Python sidecar launch and address (default `127.0.0.1:5055`, autostart on), PyTorch CPU threads (default 1) |
| `SESSION_IDLE_DAYS`, `SESSION_ABSOLUTE_DAYS`, `LOGIN_FAILURE_LIMIT`, `LOGIN_FAILURE_WINDOW_MINUTES` | No | Session idle/absolute lifetime (defaults 7/30 days) and per-email failed-login throttle (10 per 15 min, persisted in `usage_counters`) |
| `EXPENSIVE_CONCURRENCY` | No | Max concurrent CPU-heavy analysis requests before `503 SERVER_BUSY` (default 2) |
| `AI_*`, `VOICE_*`, `WEATHER_*`, `MANDI_*` `USER_DAILY_LIMIT` / `GLOBAL_DAILY_LIMIT` | No | PostgreSQL-backed daily feature budgets per user and across all users (see `.env.example` for defaults) |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS` | No | Priority 1 OpenAI-compatible provider; `LLM_TIMEOUT_MS` is the per-provider timeout budget (default 25000 so one bilingual English + Hindi note fits, 1000–60000) |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_BASE_URL` | No | Priority 2 Groq provider (default model `openai/gpt-oss-120b`; `gpt-oss` models use low reasoning effort) |
| `GEMINI_API_KEY` (alias `Gemini_API_Key`), `GEMINI_MODEL`, `GEMINI_BASE_URL` | No | Priority 3 Google Gemini through its OpenAI-compatible endpoint (default model `gemini-2.5-flash`) |
| `SARVAM_API_KEY`, `SARVAM_CHAT_MODEL` | No | Priority 4 Sarvam AI for explanations (`sarvam-105b`) and voice summaries |
| `GOOGLE_CLIENT_ID` | No | Google Identity Services client ID. When empty the Google button is hidden and `/api/auth/google` returns 503 |
| `GOOGLE_WEATHER_API_KEY` | No | Google Maps Platform Weather API v1 key (enable "Weather API" in Google Cloud). Server-side only; never sent to the browser or logs. The misspelled legacy alias `GOOGLE_WETHER_API` is still read with a startup warning. When empty the Weather page shows setup steps and other pages work normally |
| `WEATHER_TIMEOUT_MS` | No | Per-request timeout for Google Weather feeds in ms (2000–60000, default 12000) |
| `DATA_GOV_API_KEY` | No | data.gov.in API key for Mandi Bhav (sent only from the server as the `api-key` query parameter; redacted from logs/errors and never returned or bundled). When empty (and legacy `CEDA_API_KEY` is also unset) the Mandi Bhav page shows setup steps and returns `{ configured: false }`; other pages keep working. `CEDA_API_KEY` is read only as a legacy fallback with a startup warning |
| `DATA_GOV_BASE_URL` | No | data.gov.in Mandi resource URL (default `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070`) |
| `DATA_GOV_TIMEOUT_MS` | No | Per-page request timeout for data.gov.in in ms (2000–180000, default 30000) |
| `MANDI_CACHE_TTL_MINUTES` | No | Mandi meta/snapshot freshness TTL in minutes (5–10080, default 360 = 6 hours) |
| `MANDI_ARCHIVE_TTL_DAYS` | No | How long saved daily snapshots stay available to the date calendar in days (1–366, default 30); effective day-row expiry is `max(cache TTL, archive days)` |
| `MANDI_CACHE_NAMESPACE` | No | Cache key namespace inside `mandi_price_cache` (default `v1`; sanitised to `[A-Za-z0-9_-]`); tests use a scratch namespace so they never touch live rows. data.gov.in rows use `dgov:<ns>:meta` and `dgov:<ns>:day:<YYYY-MM-DD>` keys |
| `SOIL_CACHE_DIR` | No | Override the runtime cache directory (default `runtime/cache`) |

Configured AI providers are tried in the order `LLM_API_KEY` → `GROQ_API_KEY` → `GEMINI_API_KEY` / `Gemini_API_Key` → `SARVAM_API_KEY`; the next provider takes over on timeout, HTTP error or invalid JSON. With none set (or when all fail), explanations use the built-in rules. Voice summaries always use Sarvam.

### 4. Prepare the database

```bash
npm run db:setup
```

This applies [`schema.sql`](schema.sql) idempotently using `ADMIN_DATABASE_URL` (or `DATABASE_URL` if the admin URL is not set): it creates `users`, `user_sessions`, `analyses`, `weather_daily_history`, `plant_disease_scans`, `mandi_price_cache` and `usage_counters`. Re-run it after pulling changes that add tables (it is safe on existing data). For a hosted database, create the least-privilege `cropveda_app` role and use its connection string as `DATABASE_URL` — the SQL is in [`docs/DATABASE.md`](docs/DATABASE.md#least-privilege-application-role).

### 5. Build and run

```bash
npm run build   # builds web/dist (React frontend)
npm start       # starts the Node API + serves web/dist + auto-starts the Python ML sidecar
```

Open <http://127.0.0.1:4000>. First start takes roughly 30–40 seconds while the sidecar loads the soil, crop and fertilizer models; the leaf model loads on the first plant scan (a few seconds more on CPU). `GET /api/health` returns `{"ok":true}` (200) when both the database and the ML sidecar are ready, and `{"ok":false}` (503) otherwise; it never exposes dependency names or versions. Camera capture needs `localhost`, `127.0.0.1` or HTTPS; on a plain-HTTP LAN address the page explains this and upload still works.

- Frontend development: `npm run dev:web` (Vite on port 5173, proxies `/api` to 4000) while `npm start` runs the API.
- Layout/visual changes require `npm run build` and a server restart (or rely on Vite dev server).
- The Python sidecar is managed by the Node process when `ML_SERVICE_AUTOSTART=true`; logs go to `runtime/logs/`.

### 6. Run tests and checks

```bash
npm run lint      # ESLint (server + web/src)
npm test          # Node API/unit tests against the configured database (several min on remote DB)
npm run test:py   # pytest suite for the retained Python modules and security hardening, 28 tests
npm audit --omit=dev
```

Last verified runs on 2027-01-01 (after migrating Mandi Bhav to data.gov.in): lint clean; `npm run build` succeeded (2,318 modules; `web/dist/assets/index-BcYGdVCQ.js` 698.71 kB / gzip 196.64 kB, `index-DqLOiVWS.css` 145.58 kB / gzip 32.01 kB, only the pre-existing >500 kB chunk warning); `node web/scripts/check-i18n.mjs` reports 1,340 keys and 909 literal `t()` calls across 47 files. Full `npm test` (`node --test --test-concurrency=1`, against Supabase through the least-privilege `cropveda_app` pooler role): **172 tests, 171 pass, 1 fail** in the full run — the single failure was a transient remote Supabase timeout in `plantDisease.test.js` ("Plant Disease API - limits"), whose standalone re-run passed **11/11** (the rewritten `mandi.test.js` suite passed **35/35** standalone; includes the `security.test.js` suite for stateless anonymous CSRF, password change, export, delete cascade, budgets and the concurrency gate). Pytest **28 passed** (pre-existing scikit-learn pickle warnings only; `tests/test_security_hardening.py` covers checksum manifest, tampered/missing/untracked model artifacts, image pixel cap, disabled `ImageMath.eval` and PDF report escaping). `npm audit --omit=dev` 0 vulnerabilities. Browser check of the Mandi Bhav UI against a fixture API: 65/65 checks at 1440/768/360 px plus Hindi, no console errors; live local API check with real data.gov.in data: 57/57 checks; production redeploy on Vercel with `DATA_GOV_API_KEY` (legacy `CEDA_API_KEY` removed) passed a 65/65 production smoke on 2027-01-01 (latest All India 200 in 575 ms, 25 priced items, strict CSP, no key/upstream leak in responses/HTML/bundle/runtime logs). Node tests need a reachable PostgreSQL database because they exercise the real `users`/`analyses`/`weather_daily_history`/`plant_disease_scans`/`mandi_price_cache`/`usage_counters` tables and clean up their own `@cropveda.test` rows; the Mandi suite uses a scratch cache namespace and fake data.gov.in fetch, so it never calls data.gov.in or touches live `v1` cache rows.

Hindi/English UI and bilingual AI notes live-verified in the in-app browser on 2026-12-31: landing, Login/Signup, Overview, Soil, Crop, Fertilizer (Hindi verdict, SHAP labels, parameter cards, deficiency notices, AI note + English block + regenerate), Plant Disease (scan, bundled-guide notice, AI crop care guide + medicine cards, bilingual toggle, EN switch), Weather, Mandi Bhav, History, Settings and 404 — no console/CSP errors and no horizontal page overflow at 360, 768 and 1440 px (long account emails in profile cards now wrap; the only 360 px overflow, `.wx-hours-strip`, is an intended horizontal scroller). Earlier live checks covered Groq (`openai/gpt-oss-120b`) five-section crop guides with medicine cards, guide regeneration, provider failover/fallback, and the Mandi date calendar. On 2027-01-01 the Mandi Bhav data.gov.in migration was verified with a real-key local API run (57/57 checks; 25 priced anaaj for All India on anchor `2027-01-01`, saved-day calendar, 404/400 date errors, no key or upstream leak) and headless Chrome against the production build with a fixture API (65/65 checks at 1440/768/360 px plus Hindi, no console errors). Google Sign-In live button still returns 403 until the app origins are registered in Google Cloud (see Known limits).

### 7. Deploy (Vercel Container Runtime)

Production runs at **<https://cropveda-ai.vercel.app>** as one container built from the root [`Dockerfile`](Dockerfile): Node 22 + Express, the built React SPA (`web/dist`) and the Python ML sidecar (Python 3.13 venv with CPU PyTorch) in the same image, with Vercel routing traffic to port 80. Full details, env table, limits and verification are in [`docs/features/deployment.md`](docs/features/deployment.md).

- `vercel.json` sets `"framework": "container"` and `"regions": ["dub1"]`; the project is `cropveda-ai`.
- Production env vars (names only): `DATABASE_URL` (Supabase **transaction pooler** `...pooler.supabase.com:6543` URL **without** `sslmode`, user `cropveda_app.<ref>` — least-privilege role), `DATABASE_CA_CERT` (Supabase Root 2021 CA PEM, single line with literal `\n`; required in production), `SESSION_SECRET`, `ML_INTERNAL_TOKEN`, `APP_ORIGIN=https://cropveda-ai.vercel.app`, `NODE_ENV=production`, `TRUST_PROXY=1`, `COOKIE_SECURE=true`, `SOIL_CACHE_DIR=/tmp/cropveda-cache`, `UPLOAD_MAX_BYTES=4400000` (under Vercel's 4.5 MB body cap), `ML_SERVICE_AUTOSTART=true`, `ML_SERVICE_URL=http://127.0.0.1:5055`, plus optional feature keys `GEMINI_API_KEY`, `GROQ_API_KEY`, `SARVAM_API_KEY`, `GOOGLE_WEATHER_API_KEY`, `GOOGLE_CLIENT_ID`, `DATA_GOV_API_KEY` (legacy `CEDA_API_KEY` accepted as fallback).
- Deploy: `npx --yes vercel@latest deploy --prod --force`; check `curl https://cropveda-ai.vercel.app/api/health` → `{"ok":true}`.
- Local container test: `docker build -t cropveda-ai:local .` then `docker run --rm --env-file <env> -p 8080:8080 cropveda-ai:local` (see the deployment doc for the env values).
- Caveats: Hobby containers scale down after 5 minutes idle, so the first request afterwards pays a ~15–20 s Python/model cold start; `/tmp` artifacts (Grad-CAM/SHAP images, leaf photos, generated PDFs) are per-instance and lost on restart, while sessions, analyses and scans persist in PostgreSQL. Google Sign-In on the Vercel origin needs `https://cropveda-ai.vercel.app` in the Google Cloud OAuth client's Authorized JavaScript origins.

## Project structure

```text
fullstack-Soil/
├── server/
│   ├── src/
│   │   ├── index.js              # boot: config, DB check, cache init, sidecar, HTTP server, graceful shutdown
│   │   ├── app.js                # Express app, Helmet/CSP, sessions, CSRF, routes, static + SPA fallback
│   │   ├── config.js             # env parsing and validation
│   │   ├── db.js                 # pg Pool factory and SSL selection
│   │   ├── errors.js             # AppError + JSON error shape
│   │   ├── logger.js             # pino logger (redacts secrets)
│   │   ├── validation.js         # Zod schemas for auth, profile, crop, fertilizer, voice, weather, mandi
│   │   ├── middleware/           # auth, csrf (session + stateless anonymous token), budget, concurrency,
│   │   │                         # validate, errorHandler
│   │   ├── routes/               # auth.js (incl. password change, Google link, export, delete), analyses.js,
│   │   │                         # plantDisease.js, weather.js, mandi.js
│   │   └── services/             # ai, aiHindi, agronomyKnowledge, analysisMapper, artifactCache, google,
│   │                             # imageUpload, mandi, mandiCatalog, mlClient, options, passwords,
│   │                             # plantDiseaseKnowledge, plantScanMapper, sidecar, soilHealth, usage, users,
│   │                             # weather, weatherNormalize
│   ├── scripts/setupDb.js        # npm run db:setup (uses ADMIN_DATABASE_URL when set)
│   └── test/                     # api, ai, artifactCache, config, mandi, mlClient, plantDisease,
│                                 # plantKnowledge, security, soilHealth, weather tests + helpers
├── ml_service/
│   ├── server.py                 # Flask sidecar: /health /meta /soil /crop /fertilizer /plant-disease /report /voice
│   └── requirements.txt          # pinned CPU-only Python deps used by the Docker image (and manual installs)
├── web/
│   ├── public/grains/            # 25 local WebP grain photos (640×480) + CREDITS.md
│   ├── src/
│   │   ├── pages/                # Landing, Login, Privacy, Overview, Soil, Crop, Fertilizer, PlantDisease, Weather, Mandi, History, Settings, NotFound
│   │   ├── components/           # AppShell, Artifacts, ExplanationPanel, ExplainContent, LanguageToggle, UploadPanel, CameraCapture, ...
│   │   ├── context/              # AuthContext
│   │   ├── hooks/                # useActiveAnalysis
│   │   ├── i18n/                 # locale store, I18nProvider, server-message mapper, hi/ dictionaries
│   │   ├── lib/                  # api client, constants, format helpers, validation, weather helpers, mandi helpers, explanations
│   │   └── styles/               # base.css tokens, shell.css, pages.css, mandi.css
│   ├── scripts/check-i18n.mjs    # dictionary key checker
│   └── vite.config.js
├── backend/                      # retained Python modules used by sidecar (models, Grad-CAM/SHAP, plant disease, PDF, voice,
│                                 # inference/model_integrity.py + inference/image_safety.py hardening helpers)
├── models/                       # trained model artifacts + checksums.sha256 integrity manifest
├── plant-disease/                # leaf disease model: best_indian_crop_disease_effnetb2.pth, class_labels.json, notebook
├── tests/                        # pytest suite for the retained Python modules + security hardening (28 tests)
├── runtime/                      # gitignored: cache/, logs/, smoke.mjs
├── schema.sql                    # idempotent DDL for v2 tables
├── docs/                         # architecture, API, DB, requirements, security record, feature docs
├── .github/workflows/            # security CI: lint, i18n check, build, npm audit, pytest
├── Dockerfile                    # Vercel container image: web build + prod Node deps + Python 3.13 ML venv
├── .dockerignore                 # keeps .env, node_modules, web/dist, runtime and tests out of the image
├── vercel.json                   # Container framework preset, dub1 region
├── .env.example
├── eslint.config.js
└── package.json
```

### Model files in `models/`

| File | Used by | Notes |
|---|---|---|
| `best_soil_resnet18.pth` | `backend/inference/soil_model.py` via sidecar | ResNet18 checkpoint; reads `model_state_dict` + `class_names` if present, else 5 default classes |
| `crop_recommendation_model.pkl` | `backend/inference/crop_model.py` via sidecar | Pickled sklearn model; 7 features; returns a lowercase crop name |
| `fertilizer_xgb_model.json` | `backend/inference/fertilizer_model.py` via sidecar | Preferred XGBoost model |
| `fertilizer_xgb_model.pkl` | same | Fallback when the JSON file is missing |
| `ordinal_encoder.pkl` | fertilizer + SHAP | Encodes the 7 categorical features |
| `target_encoder.pkl` | fertilizer + SHAP | Decodes the 7 fertilizer classes |

Every artifact in `models/` plus the leaf model and label map in `plant-disease/` is pinned by SHA-256 in [`models/checksums.sha256`](models/checksums.sha256). Python model loaders verify the checksum at load time and refuse missing, tampered, untracked or out-of-root paths (`backend/inference/model_integrity.py`); `.pth` checkpoints load with `weights_only=True`. After intentionally replacing a model, regenerate the manifest with `sha256sum` (or `Get-FileHash -Algorithm SHA256`).

### Plant disease model files in `plant-disease/`

| File | Used by | Notes |
|---|---|---|
| `best_indian_crop_disease_effnetb2.pth` | `backend/inference/plant_disease_model.py` via sidecar | `tf_efficientnet_b2.ns_jft_in1k` checkpoint (~30 MB); loaded lazily on the first leaf scan |
| `class_labels.json` | same | Ordered 76 labels (`Crop___Condition`) across 18 crops |
| `plant_disease.ipynb` | nothing at runtime | Training notebook kept for reference. Secret scan confirmed no Kaggle token is stored in it: the first cell only sets an empty `KAGGLE_API_TOKEN` environment placeholder and the datasets are downloaded with the Kaggle CLI. If you run it in Colab, supply your own token through Colab Secrets and never commit it |
| `last_checkpoint.pth` | nothing | Leftover training checkpoint (~94 MB); safe to delete if disk space matters |

## Legacy cleanup

The old Flask app (`backend/app.py`), its static UI (`frontend/`), the legacy-only helpers (`backend/database.py`, `model.py`, `preprocessing.py`, `augmentation.py`, `inference/fusion.py`, `backend/requirements.txt`), the legacy Flask tests and the `soil_records` table were removed. `backend/` keeps only the modules the Python sidecar imports: `inference/` (soil, crop, fertilizer, plant disease, Grad-CAM, SHAP), `report/report_generator.py` and `sarvam_voice.py`. Port 5000 is no longer used.

## Known limits

- Single Node instance only. Runtime images are local to the machine and are cleared on restart, so after a restart pages show an "image no longer available" placeholder while all predictions, explanations, history, reports and voice still work. Leaf photos expire the same way; saved leaf scans keep their result, bundled guide and AI crop care guide.
- Plant disease detection recognises one leaf from 18 crops (76 classes from the bundled notebook). It is a decision aid, not a lab diagnosis or prescription. The AI crop care guide may suggest active ingredients with formulation (no brand names or numeric doses; banned ingredients and numeric-dose cards are dropped server-side), but farmers must follow the printed product label and confirm with a local agriculture officer or Krishi Vigyan Kendra. Unusual crops, multiple leaves or field-wide problems are out of scope. When every AI provider is unavailable the rules guide names no medicine.
- Leaf camera capture uses the browser camera inside the page, so `http://127.0.0.1`, `http://localhost` or HTTPS is required; plain-HTTP LAN origins show an explanation and keep file upload available.
- No password reset, email verification or MFA (out of scope for v2). Signed-in users can change their password and delete their account in Settings; the first password for a Google-only account must be created through the Google flow (no email reset).
- Google Sign-In is implemented and unit-tested with mocked verification; it requires a real `GOOGLE_CLIENT_ID` and browser origin registration in Google Cloud to use live. On the Vercel origin the Google button currently fails with 403 until `https://cropveda-ai.vercel.app` is added to the OAuth client's Authorized JavaScript origins. Google sign-in never auto-links an existing password account: sign in with the password first, then link Google from Settings (and unlink it there while a password exists).
- Pillow 13.0.0 is the latest PyPI release and carries a reported CVE (GHSA-rr9w-vmjp-9cg9) with no fixed release yet. The app mitigates the exposed path by disabling `ImageMath.eval` and enforcing an explicit pixel cap (25M pixels) before any image decode in `backend/inference/image_safety.py`; upgrade Pillow in `ml_service/requirements.txt` once a patched release is published.
- Vercel deployment uses the Container Runtime beta, one container for Node + the Python sidecar (2 GB memory / 1 vCPU / 300 s max duration on Hobby; image ~3.5 GB uncompressed). Containers scale down after 5 minutes idle, so the first request afterwards waits ~15–20 s for the sidecar to load models, and `/tmp/cropveda-cache` artifacts do not survive a restart (DB rows do). Request bodies above Vercel's 4.5 MB cap are rejected by the platform before reaching the app, so production sets `UPLOAD_MAX_BYTES=4400000`. Git auto-deploy is not connected; deploy with `vercel deploy --prod` (see [`docs/features/deployment.md`](docs/features/deployment.md)). Other hosts can run the same image; set `NODE_ENV=production`, HTTPS via a reverse proxy, `COOKIE_SECURE=true`, `TRUST_PROXY` and restrict `APP_ORIGIN`.
- Vercel uses `DATABASE_URL` on the Supabase transaction pooler (`aws-1-eu-west-1.pooler.supabase.com:6543`, user `cropveda_app.<ref>` — a least-privilege role with SELECT/INSERT/UPDATE/DELETE on the seven app tables, no DDL, no `BYPASSRLS`) with **no** `sslmode` parameter, plus `DATABASE_CA_CERT` holding the Supabase Root 2021 CA PEM so `pg` verifies TLS with `rejectUnauthorized: true`. `?sslmode=require` would make `pg` fail with `self-signed certificate in certificate chain`; production refuses to start if a remote database has no CA cert or uses `sslmode=disable/allow/prefer`.
- When a provider fails or returns invalid JSON the next configured provider is tried; offline rules explanations are used when no AI key is configured or all providers fail. The UI labels the source (`AI-assisted · model` or `Agronomy guide`) and the rules footnote explains when the live AI was unavailable. Rules guides never name medicines or doses.
- The Python sidecar is single-process and loads models once; a sidecar crash makes analysis/report/voice endpoints return 503 until the Node server is restarted.
- Weather data needs outbound HTTPS from the Node server to `weather.googleapis.com` and `geocoding-api.open-meteo.com`, and a Google Cloud project with the Weather API enabled and billing/quota available. Weather caches are in-memory and reset on restart. Google's hourly history covers the last 24 hours only; longer history is the CropVeda AI daily log, which grows by one row per day the user opens the Weather page (latest 14 shown). Official public alerts are not available in every country/region — when Google returns 404 for alerts the dashboard quietly shows no official alerts, while advisories are still computed locally. Advisories are decision aids, not official warnings, and there is no minute-by-minute nowcast or rain radar.
- Mandi Bhav depends on outbound HTTPS from the Node server to the data.gov.in resource `9ef84268-d588-465a-a308-a864a43d0070` (Current Daily Price of Various Commodities from Various Markets (Mandi), Agmarknet / Ministry of Agriculture and Farmers Welfare) and a valid `DATA_GOV_API_KEY` (legacy `CEDA_API_KEY` accepted as a fallback with a startup warning). The key is sent only from the server as the `api-key` query parameter and redacted from errors/logs. data.gov.in publishes **only the current day's prices** and no arrival quantities, so the server downloads the full paginated feed (~9 pages of 1,000 / ~8,400 records in the 2027-01-01 live check; hard caps 40 pages / 40,000 records, 30 s timeout) in one shared single-flight background refresh per 6-hour meta TTL, aggregates it per state and All India into daily snapshots stored in `mandi_price_cache` (`dgov:<ns>:meta` and `dgov:<ns>:day:<YYYY-MM-DD>`, kept 30 days by default), and serves every state and saved day from PostgreSQL. A request waits at most ~1.5 s for an in-flight refresh and otherwise shows the saved board (`refreshing: true` while the page polls every 3 s); failed refreshes cool down 60 s and HTTP 429 honours `Retry-After` (default 5 min, capped at 1 h). Dates after the feed anchor are disabled in the calendar and rejected by the API (400 `MANDI_DATE_AFTER_FEED`); past days are served only from saved snapshots, and an unsaved past day returns 404 `MANDI_DATE_NOT_ARCHIVED` (the calendar enables only the latest feed day and `availableDates`). The latest view always shows "Latest available rates" with the data-as-of date and days-before-today, never "today's rate". Many states report only a subset of the 25 anaaj on a given day (calm empty cards), `arrival` is always `null`, and when the feed is busy/key-rejected/unreachable with no saved snapshot, `/api/mandi/overview` returns a curated 503 (`MANDI_BUSY` with retry minutes, `MANDI_KEY_INVALID` naming `DATA_GOV_API_KEY`, or `MANDI_UNAVAILABLE`). The catalog is a curated 25-item anaaj basket covering every anaaj-type commodity in the feed (10 cereals & millets, 9 pulses, 6 oilseeds); vegetables, fruits, spices and oils are excluded. Prices are modal rates averaged across mandis in the selected state (All India by default), min/max are the lowest/highest across those mandis (whole-grain forms preferred over split/dal), not a specific mandi quote. Basket values are estimates only — nothing is ordered, paid for or sent to a trader.
