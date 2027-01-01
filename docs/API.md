# API Reference — CropVeda AI v2

Base URL (local): `http://127.0.0.1:4000`

Conventions:

- **Auth** is a server-side session cookie `cropveda.sid` (HttpOnly, SameSite=Lax, 30-day rolling). Obtain it via `/api/auth/register`, `/api/auth/login` or `/api/auth/google`.
- **CSRF**: every unsafe request (`POST`, `PATCH`, `PUT`, `DELETE`) under `/api` must send the `csrfToken` from `GET /api/auth/session` in the `X-CSRF-Token` header. Signed-in requests must use the token stored in their session (rotated after login/register/Google sign-in/password change). Signed-out visitors receive a stateless signed token (`v1.<exp>.<nonce>.<sig>`, 2 h TTL) and no session row is created; it is accepted only while signed out. A browser `Origin` header, when present, must match the configured app origin, and `Sec-Fetch-Site: cross-site` is rejected.
- **Errors** use one shape:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "Please check the highlighted fields.", "fields": { "email": "Enter a valid email address." }, "requestId": 42 } }
  ```
  `fields` appears on validation errors, `requestId` is added by the error handler. Unhandled server errors return 500 `INTERNAL_ERROR` with a generic message. 5xx `AppError` messages are hidden behind that generic apology unless the service explicitly marks a curated, safe message as exposed — currently the Mandi Bhav 503s (`MANDI_KEY_INVALID`, `MANDI_BUSY`, `MANDI_UNAVAILABLE`, `MANDI_NOT_CONFIGURED`).
- **Ownership**: another user's analysis ID returns 404 `ANALYSIS_NOT_FOUND` and another user's plant scan ID returns 404 `SCAN_NOT_FOUND` (never 403). Unauthenticated `/api/analyses*`, `/api/plant-disease*`, `/api/weather*` and `/api/mandi*` calls return 401 `UNAUTHENTICATED`.
- **Unknown `/api/*` routes** return 404 `NOT_FOUND` JSON. Non-API `GET` routes serve the SPA (`web/dist/index.html`).
- **Rate limit** responses are 429 `RATE_LIMITED` with `Retry-After` / standard `RateLimit` headers. Reaching a daily per-user/global feature budget returns 429 `DAILY_LIMIT_REACHED`. When the CPU-heavy concurrency gate is full, requests get 503 `SERVER_BUSY` with `Retry-After: 5`.
- **Account DTO** (`user`) includes `googleLinked` and `hasPassword` booleans instead of any hash/subject identifiers.

Quick index:

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Readiness boolean (`{ ok }`) for DB + ML sidecar |
| GET | `/api/meta` | public | Static options, languages, feature flags |
| GET | `/api/auth/session` | public (cookie) | Current user, CSRF token, Google client ID, runtime config |
| POST | `/api/auth/register` | CSRF | Create account + session |
| POST | `/api/auth/login` | CSRF | Password login |
| POST | `/api/auth/google` | CSRF | Google ID-token login / registration |
| POST | `/api/auth/logout` | session + CSRF | Destroy session |
| PATCH | `/api/me` | session + CSRF | Update farmer profile |
| POST | `/api/me/password` | session + CSRF | Change password (verifies current password, signs out other sessions) |
| POST | `/api/me/link-google` | session + CSRF | Link Google account (same email, unused subject) |
| DELETE | `/api/me/link-google` | session + CSRF | Unlink Google (only when a password exists) |
| GET | `/api/me/export` | session | Download own data as JSON |
| DELETE | `/api/me` | session + CSRF | Permanently delete account and data |
| GET | `/api/analyses` | session | Paginated own analyses |
| GET | `/api/analyses/active` | session | Newest draft, else newest analysis, else null |
| POST | `/api/analyses` | session + CSRF | Upload soil photo → soil type, Grad-CAM, explanation |
| GET | `/api/analyses/:id` | session | Own full analysis + artifact availability |
| POST | `/api/analyses/:id/crop` | session + CSRF | Top 5 crop recommendation + explanation |
| POST | `/api/analyses/:id/fertilizer` | session + CSRF | Fertilizer, SHAP, deficiency check + explanation |
| POST | `/api/analyses/:id/explanation/:stage` | session + CSRF | Regenerate AI/rules explanation for a stage |
| GET | `/api/analyses/:id/artifacts/:kind` | session | Own runtime `image`, `gradcam` or `shap` |
| POST | `/api/analyses/:id/report` | session + CSRF | Generate + stream PDF report |
| POST | `/api/analyses/:id/voice` | session + CSRF | Server-composed voice summary |
| DELETE | `/api/analyses/:id` | session + CSRF | Delete analysis + cached artifacts |
| POST | `/api/plant-disease` | session + CSRF | Upload a leaf photo → crop, condition or healthy, top 5, bundled guide + AI crop care guide (with medicine cards) |
| GET | `/api/plant-disease/scans` | session | Paginated own leaf scans |
| GET | `/api/plant-disease/scans/:id` | session | Own leaf scan result, bundled guide, AI crop care guide + photo status |
| POST | `/api/plant-disease/scans/:id/explanation` | session + CSRF | Regenerate the leaf scan AI crop care guide |
| GET | `/api/plant-disease/scans/:id/photo` | session | Own cached leaf photo (TTL-limited) |
| DELETE | `/api/plant-disease/scans/:id` | session + CSRF | Delete leaf scan + cached photo |
| GET | `/api/weather` | session | Saved farm weather overview, advisories, history + daily log (`?fresh=1` bypasses caches) |
| GET | `/api/weather/search?q=` | session | Town/city search for the farm location (India first, max 8) |
| PUT | `/api/weather/location` | session + CSRF | Validate and save the farm location in `farm_context.weatherLocation` |
| POST | `/api/weather/explanation` | session + CSRF | Weather field note (AI with deterministic rules fallback, not stored) |
| GET | `/api/mandi/overview?state=&date=` | session | Mandi Bhav anaaj price board from the cached data.gov.in daily feed (state 0-36, default 0 = All India; optional `date=YYYY-MM-DD` for a saved snapshot day or the latest feed day) |

---

## Public

### GET `/api/health`

Readiness probe. `Cache-Control: no-store`. Checks the database and the Python ML sidecar, but returns only a boolean so dependency names/versions are not disclosed.

**200** `{ "ok": true }`
**503** `{ "ok": false }` when the database or sidecar is not ready.

### GET `/api/meta`

`Cache-Control: public, max-age=300`. Returns static vocabularies and feature flags:

```json
{
  "soilClasses": ["Black Soil", "Cinder Soil", "Laterite Soil", "Peat Soil", "Yellow Soil"],
  "cropLabels": { "rice": "Rice", "jute": "Jute", "...": "..." },
  "categoricalOptions": {
    "soilType": ["Clay", "Loamy", "Sandy", "Silt"],
    "cropType": ["Cotton", "Maize", "Potato", "Rice", "Sugarcane", "Tomato", "Wheat"],
    "growthStage": ["Flowering", "Harvest", "Sowing", "Vegetative"],
    "season": ["Kharif", "Rabi", "Zaid"],
    "irrigationType": ["Canal", "Drip", "Rainfed", "Sprinkler"],
    "previousCrop": ["Cotton", "Maize", "Potato", "Rice", "Sugarcane", "Tomato", "Wheat"],
    "region": ["Central", "East", "North", "South", "West"]
  },
  "fertilizerClasses": ["Compost", "DAP", "MOP", "NPK", "SSP", "Urea", "Zinc Sulphate"],
  "fertilizerFeatureKeys": ["soilType", "soilPh", "moisture", "..."],
  "voiceLanguages": ["en-IN", "hi-IN", "bn-IN", "ta-IN", "te-IN", "kn-IN", "ml-IN", "mr-IN", "gu-IN", "pa-IN", "od-IN"],
  "googleSignInEnabled": false,
  "weatherEnabled": true,
  "mandiEnabled": true
}
```

The AI provider id is intentionally not exposed on this public endpoint; provider/model names appear only on generated explanations. Providers are tried in order `LLM_API_KEY` → `GROQ_API_KEY` → `GEMINI_API_KEY` (alias `Gemini_API_Key`) → `SARVAM_API_KEY` → deterministic rules, with automatic failover. `weatherEnabled` is `true` when a Google Weather API key (`GOOGLE_WEATHER_API_KEY`, or legacy alias `GOOGLE_WETHER_API`) is configured on the server. `mandiEnabled` is `true` when `DATA_GOV_API_KEY` (or the legacy fallback `CEDA_API_KEY`) is configured on the server; the key and upstream URLs are never returned.

### GET `/api/auth/session`

`Cache-Control: no-store`. Signed-in: returns the user and session-bound CSRF token. Signed-out: returns a stateless signed CSRF token and does **not** create a session row or set a session cookie.

```json
{
  "user": {
    "id": "uuid",
    "email": "farmer@example.com",
    "fullName": "Kavita Deshmukh",
    "avatarUrl": null,
    "location": "Nashik, Maharashtra",
    "farmName": "Godavari block",
    "preferredLanguage": "hi-IN",
    "farmContext": { "cropInputs": { "...": "..." }, "fertilizerInputs": { "...": "..." } },
    "googleLinked": false,
    "hasPassword": true,
    "createdAt": "2026-12-29T14:51:10.371Z"
  },
  "csrfToken": "<base64url>",
  "googleClientId": null,
  "config": { "artifactTtlMinutes": 30, "maxUploadBytes": 5242880, "weatherEnabled": true, "mandiEnabled": true }
}
```

`user` is `null` when signed out. `googleClientId` is `null` unless `GOOGLE_CLIENT_ID` is configured. `config.weatherEnabled` is `false` when no Google Weather API key is set, which makes the SPA show the Weather setup notice instead of a dashboard. `config.mandiEnabled` is `false` when no `DATA_GOV_API_KEY` (and no legacy `CEDA_API_KEY`) is set, which hides the Mandi Bhav nav/card and makes `/mandi` show setup steps.

---

## Authentication and profile

### POST `/api/auth/register`

Body (strict JSON):
```json
{ "fullName": "Kavita Deshmukh", "email": "farmer@example.com", "password": "Field2026pass" }
```
- `fullName` 2–120 chars, `email` valid and stored lowercase, `password` 10–128 chars with at least one letter and one number, not in a small common-password list.

**201** `{ "user": { ... }, "csrfToken": "<new token>" }`. Sets session cookie.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Field errors in `fields` |
| 409 | `EMAIL_IN_USE` | Email already registered |
| 429 | `RATE_LIMITED` | Register limiter (10 per hour per IP) |

### POST `/api/auth/login`

Body: `{ "email": "...", "password": "..." }`.

**200** `{ "user": {...}, "csrfToken": "<new token>" }` (session regenerated; previous session ID invalid).

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/invalid fields |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password, or Google-only account without a password |
| 429 | `RATE_LIMITED` | Auth limiter (20 per 15 min per IP) or per-email failed-login throttle (10 failures / 15 min, persisted in `usage_counters`) |

### POST `/api/auth/google`

Body: `{ "credential": "<Google ID token>" }`.

**200** `{ "user": {...}, "csrfToken": "<new token>" }`. Creates a passwordless account or reuses the account already linked to that Google subject. It **never** auto-links Google to an existing password account; the user must sign in with their password and link Google from Settings.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Credential missing/too short |
| 401 | `GOOGLE_INVALID` | Token failed verification |
| 409 | `GOOGLE_LINK_REQUIRED` | Email belongs to an existing password account with no Google link; sign in with password, then link Google |
| 409 | `ACCOUNT_CONFLICT` | Email is linked to a different Google subject (or another sign-in method conflict) |
| 503 | `GOOGLE_UNAVAILABLE` | `GOOGLE_CLIENT_ID` is not configured |

### POST `/api/auth/logout`

Requires session. Destroys the session and clears the cookie. **200** `{ "success": true }`.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | Not signed in |
| 403 | `CSRF_TOKEN_INVALID` / `ORIGIN_NOT_ALLOWED` | Missing token or bad origin |

### PATCH `/api/me`

Requires session. Body (strict; at least one field):
```json
{ "fullName": "Kavita D.", "location": "Nashik, Maharashtra", "farmName": "Godavari block", "preferredLanguage": "hi-IN" }
```
`location` and `farmName` may be `null` or `""` to clear. `preferredLanguage` must be one of the 11 supported codes.

**200** `{ "user": {...} }`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Unknown key, bad value, or empty object |

### POST `/api/me/password`

Requires session + CSRF. Body (strict): `{ "currentPassword": "...", "newPassword": "..." }`. New password follows the registration policy (10–128 chars, letter + number, not a common password).

**200** `{ "success": true, "csrfToken": "<rotated token>" }`. All other sessions for the account are deleted; the current session is regenerated. Use the returned `csrfToken` for subsequent unsafe requests.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Weak/invalid new password or missing current password |
| 401 | `INVALID_CURRENT_PASSWORD` | Current password is wrong |
| 409 | `PASSWORD_NOT_SET` | Account is Google-only and has no password |

### POST `/api/me/link-google`

Requires session + CSRF. Body (strict): `{ "credential": "<Google ID token>" }`. The Google email must match the account email and the Google subject must not be linked to another account.

**200** `{ "user": {...} }` with `googleLinked: true`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Credential missing/too short |
| 401 | `GOOGLE_INVALID` | Token failed verification |
| 409 | `GOOGLE_EMAIL_MISMATCH` | Google email differs from the account email |
| 409 | `ACCOUNT_CONFLICT` | Google subject already linked elsewhere / another Google account linked to this user |
| 503 | `GOOGLE_UNAVAILABLE` | `GOOGLE_CLIENT_ID` is not configured |

### DELETE `/api/me/link-google`

Requires session + CSRF. **200** `{ "user": {...} }` with `googleLinked: false`. Refuses with 409 `LAST_SIGN_IN_METHOD` if the account has no password.

### GET `/api/me/export`

Requires session. Returns `Cache-Control: no-store` and `Content-Disposition: attachment; filename="cropveda-my-data.json"` with `{ exportedAt, account, analyses[], plantScans[], weatherHistory[] }`. Photos/reports are not included (they are never persisted in the database).

### DELETE `/api/me`

Requires session + CSRF. Body (strict): `{ "confirm": "DELETE", "password": "..." }` (`password` is optional for Google-only accounts, required for accounts with a password).

**200** `{ "success": true }`. Deletes the user (cascading analyses, plant scans, weather history), their sessions and usage counters, and removes cached artifacts/leaf photos. Clears the session cookie.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `confirm` is not `DELETE` |
| 400 | `PASSWORD_REQUIRED` | Password account but password omitted |
| 401 | `INVALID_PASSWORD` | Wrong password |

---

## Analyses

### Analysis DTO

Returned by `POST /api/analyses`, `GET /api/analyses/:id`, stage endpoints and explanation regeneration:

```json
{
  "analysis": {
    "id": "uuid",
    "status": "draft | complete",
    "createdAt": "ISO", "updatedAt": "ISO", "completedAt": "ISO | null",
    "progress": { "soil": true, "crop": true, "fertilizer": false },
    "soil": {
      "result": { "soilType": "Cinder Soil", "confidence": 1, "classId": 1, "probabilities": [{ "soilType": "Cinder Soil", "probability": 1 }] },
      "explanation": { "title": "...", "summary": "...", "sections": [{ "heading": "...", "body": "..." }], "actions": ["..."], "translations": { "hi": { "title": "...", "summary": "...", "sections": [{ "heading": "...", "body": "..." }], "actions": ["..."] } }, "source": "ai | rules", "provider": "openai/gpt-oss-120b | gemini-2.5-flash | sarvam-105b | CropVeda AI agronomy rules", "generatedAt": "ISO", "fallbackReason": "optional" },
      "artifacts": { "image": true, "gradcam": true }
    },
    "crop": {
      "inputs": { "nitrogen": 90, "phosphorus": 42, "potassium": 43, "temperature": 25, "humidity": 70, "ph": 6.5, "rainfall": 200 },
      "result": {
        "recommendedCrop": "rice", "recommendedCropLabel": "Rice", "confidence": 0.54,
        "topCrops": [{ "crop": "rice", "label": "Rice", "probability": 0.54 }]
      },
      "explanation": { "...": "..." }
    },
    "fertilizer": {
      "inputs": { "...19 fields...": "..." },
      "result": {
        "fertilizer": "MOP", "confidence": 0.323,
        "topFertilizers": [{ "fertilizer": "MOP", "probability": 0.323 }],
        "topFeatures": [{ "feature": "Soil pH", "shapValue": 0.12 }],
        "health": { "score": 79.29, "status": "Good", "deficiencies": [], "recommendations": [], "parameters": { "...": "..." } }
      },
      "explanation": { "...": "..." },
      "artifacts": { "shap": true }
    },
    "health": { "...same health object as fertilizer.result.health, or null..." },
    "artifacts": { "gradcam": true, "shap": true, "report": false, "image": true, "expiresAt": "ISO | null", "remainingSeconds": 1642 }
  }
}
```

Stage objects (`soil`, `crop`, `fertilizer`) are `null` until that stage runs. Artifact booleans reflect the live runtime cache at request time.

#### Explanation object (bilingual)

Every explanation returned by analysis stages, `POST /api/analyses/:id/explanation/:stage`, plant scan endpoints and `POST /api/weather/explanation` has the same base shape:

```json
{
  "title": "English title",
  "summary": "English summary (20–900 chars)",
  "sections": [{ "heading": "English heading", "body": "English body" }],
  "actions": ["English action"],
  "translations": {
    "hi": {
      "title": "हिंदी शीर्षक",
      "summary": "हिंदी सारांश",
      "sections": [{ "heading": "हिंदी शीर्षक", "body": "हिंदी विवरण" }],
      "actions": ["हिंदी कदम"]
    }
  },
  "source": "ai | rules",
  "provider": "openai/gpt-oss-120b | gemini-2.5-flash | sarvam-105b | CropVeda AI agronomy rules",
  "generatedAt": "ISO",
  "fallbackReason": "not_configured | timeout | invalid_response | provider_error (rules only)"
}
```

- The top-level English fields are the canonical data; `translations.hi` is the Hindi companion generated in the same provider call (or by the bilingual rules fallback). The server requires the Hindi block: same number and order of `sections` and `actions` (and `medicines` for plant guides with cards). A missing/malformed Hindi block is treated as `invalid_response` (one corrective retry, then next provider, then rules fallback). Rules fallbacks always include `translations.hi`.
- Hindi medicine items carry only `{ purpose, howToUse, safety }` per English card, index-aligned; the English active-ingredient `name` and `type` are kept. Hindi numeric doses are rejected.
- The API stays language-neutral (English + Hindi together, no `?lang=` parameter). The SPA picks the active language, and the **Read in both languages** button (`cropveda.explainBoth`) shows both.
- Notes stored before this contract have no `translations.hi`; clients must treat the block as optional when reading old rows (the UI shows a notice to rewrite/regenerate).

### GET `/api/analyses`

Query: `page` (default 1, ≥ 1), `limit` (default 10, 1–50). `Cache-Control: no-store`.

**200**
```json
{
  "items": [{
    "id": "uuid", "status": "complete", "soilType": "Cinder Soil", "soilConfidence": 1,
    "recommendedCrop": "rice", "recommendedCropLabel": "Rice", "recommendedCropConfidence": 0.54,
    "recommendedFertilizer": "MOP", "recommendedFertilizerConfidence": 0.323,
    "healthScore": 79.29, "healthStatus": "Good",
    "hasCrop": true, "hasFertilizer": true,
    "createdAt": "ISO", "completedAt": "ISO"
  }],
  "page": 1, "limit": 10, "total": 2, "totalPages": 1
}
```
**400** `VALIDATION_ERROR` for invalid page/limit.

### GET `/api/analyses/active`

**200** `{ "analysis": <DTO | null> }` — newest draft if one exists, otherwise the newest analysis, otherwise `null`.

### POST `/api/analyses`

Content type `multipart/form-data`, single field `image` (JPG, PNG or WebP; ≤ `UPLOAD_MAX_BYTES`, default 5 MB; at least 32×32 px, at most 12000 px per side). Runs the soil model, Grad-CAM and the soil explanation.

**201** `{ "analysis": <DTO> }`.

| Status | Code | When |
|---|---|---|
| 400 | `IMAGE_REQUIRED` | No `image` file |
| 400 | `IMAGE_TOO_SMALL` / `IMAGE_TOO_LARGE` | Dimension limits |
| 400 | `UNEXPECTED_UPLOAD` | Wrong field name or multiple files |
| 413 | `PAYLOAD_TOO_LARGE` | File above upload limit |
| 415 | `UNSUPPORTED_IMAGE` | Not a readable JPG/PNG/WebP |
| 503 | `ML_UNAVAILABLE` | Sidecar down or model failure |
| 429 | `RATE_LIMITED` | Analysis limiter (30 per 15 min per user) |

```bash
curl -c cookies.txt http://127.0.0.1:4000/api/auth/session > session.json
# register/login first, read csrfToken from the response, then:
curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -F "image=@soil-photo.jpg" http://127.0.0.1:4000/api/analyses
```

### GET `/api/analyses/:id`

`:id` must be a UUID (else 400 `VALIDATION_ERROR`). **200** `{ "analysis": <DTO> }`. Unknown or foreign ID → 404 `ANALYSIS_NOT_FOUND`.

### POST `/api/analyses/:id/crop`

JSON body (strict numbers, all required):

| Field | Range |
|---|---|
| `nitrogen`, `phosphorus`, `potassium` | 0–1000 |
| `temperature` | −20–60 |
| `humidity` | 0–100 |
| `ph` | 0–14 |
| `rainfall` | 0–10000 |

**200** `{ "analysis": <DTO> }` — top 5 crops; the fertilizer stage is reset and stale `shap.png`/`report.pdf` are removed.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/out-of-range/unknown fields |
| 404 | `ANALYSIS_NOT_FOUND` | Unknown or foreign ID |
| 409 | `SOIL_STEP_REQUIRED` | Soil photo step not run |
| 503 | `ML_UNAVAILABLE` | Sidecar down |

### POST `/api/analyses/:id/fertilizer`

JSON body (strict, all 19 required):

| Field | Type / range |
|---|---|
| `soilType` | `Clay`, `Loamy`, `Sandy`, `Silt` |
| `soilPh` | 0–14 |
| `moisture` | 0–100 |
| `organicCarbon` | 0–100 |
| `electricalConductivity` | 0–100 |
| `nitrogen`, `phosphorus`, `potassium` | 0–1000 |
| `temperature` | −20–60 |
| `humidity` | 0–100 |
| `rainfall` | 0–10000 |
| `cropType` | `Cotton`, `Maize`, `Potato`, `Rice`, `Sugarcane`, `Tomato`, `Wheat` |
| `growthStage` | `Flowering`, `Harvest`, `Sowing`, `Vegetative` |
| `season` | `Kharif`, `Rabi`, `Zaid` |
| `irrigationType` | `Canal`, `Drip`, `Rainfed`, `Sprinkler` |
| `previousCrop` | `Cotton`, `Maize`, `Potato`, `Rice`, `Sugarcane`, `Tomato`, `Wheat` |
| `region` | `Central`, `East`, `North`, `South`, `West` |
| `fertilizerUsedLastSeason` | 0–10000 |
| `yieldLastSeason` | 0–100000 |

**200** `{ "analysis": <DTO> }` — marks the analysis `complete`, stores fertilizer result, SHAP top features, deficiency check and explanation.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid/missing fields or unknown category |
| 404 | `ANALYSIS_NOT_FOUND` | Unknown or foreign ID |
| 409 | `CROP_STEP_REQUIRED` | Crop step not run |
| 503 | `ML_UNAVAILABLE` | Sidecar down |

### POST `/api/analyses/:id/explanation/:stage`

`:stage` ∈ `soil`, `crop`, `fertilizer`. No body required. Regenerates the explanation for that stage and stores it.

**200** `{ "analysis": <DTO> }`.

| Status | Code | When |
|---|---|---|
| 404 | `STAGE_NOT_FOUND` | Unknown stage |
| 404 | `ANALYSIS_NOT_FOUND` | Unknown or foreign ID |
| 409 | `STAGE_NOT_READY` | That stage has not been run |
| 429 | `RATE_LIMITED` | AI limiter (20 per 15 min per user) |

The call returns 200 even when the provider fails: the explanation then has `source: "rules"` and `fallbackReason`.

### GET `/api/analyses/:id/artifacts/:kind`

`:kind` ∈ `image`, `gradcam`, `shap`. Requires ownership and a live cache entry.

**200** image bytes with `Cache-Control: private, no-store, max-age=0` and `Content-Disposition: inline`.

| Status | Code | When |
|---|---|---|
| 404 | `ANALYSIS_NOT_FOUND` | Unknown or foreign ID |
| 404 | `ARTIFACT_NOT_FOUND` | Unknown kind |
| 404 | `ARTIFACT_EXPIRED` | Cache entry missing, expired or wiped by restart |

### POST `/api/analyses/:id/report`

No body required. Requires ownership and a completed test. The sidecar writes `report.pdf` into the runtime cache dir (images embedded only if still cached).

**200** `application/pdf` with `Content-Disposition: attachment; filename="cropveda-report-<first 8 chars>.pdf"` and `Cache-Control: private, no-store`.

| Status | Code | When |
|---|---|---|
| 404 | `ANALYSIS_NOT_FOUND` | Unknown or foreign ID |
| 409 | `ANALYSIS_INCOMPLETE` | Fertilizer step not completed |
| 500 | `REPORT_FAILED` | Generator failed or produced no file |
| 429 | `RATE_LIMITED` | Report limiter (15 per 15 min per user) |

### POST `/api/analyses/:id/voice`

Body (optional, strict): `{ "language": "hi-IN" }`. If omitted, the user's `preferredLanguage` is used. The summary text is composed on the server from the stored analysis; clients cannot send text.

**200**
```json
{
  "audio": "<base64 WAV>",
  "mimeType": "audio/wav",
  "language": "hi-IN",
  "translatedText": "<Hindi text that was spoken>"
}
```
`Cache-Control: no-store`. The frontend plays `data:audio/wav;base64,<audio>`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Unsupported language |
| 404 | `ANALYSIS_NOT_FOUND` | Unknown or foreign ID |
| 409 | `ANALYSIS_INCOMPLETE` | Fertilizer step not completed |
| 502 | `VOICE_FAILED` | Sarvam translation/TTS error |
| 503 | `VOICE_UNAVAILABLE` | Sarvam key not configured on the sidecar |
| 429 | `RATE_LIMITED` | Voice limiter (15 per 15 min per user) |

### DELETE `/api/analyses/:id`

Deletes the owned row and removes its runtime cache directory. **200** `{ "success": true }`. Unknown/foreign ID → 404 `ANALYSIS_NOT_FOUND`.

---

## Plant Disease Detection

All `/api/plant-disease*` routes require a signed-in session (`401 UNAUTHENTICATED` otherwise); every query filters by the session user and foreign, unknown or malformed scan IDs return 404 `SCAN_NOT_FOUND`. The bundled leaf classifier (`plant-disease/best_indian_crop_disease_effnetb2.pth`, `tf_efficientnet_b2.ns_jft_in1k`, 76 classes across 18 crops) runs inside the Python sidecar; the Node API validates the photo, owns the result, bundled guide and AI crop care guide, and keeps the leaf photo only in the runtime cache.

**Scan DTO**

```json
{
  "scan": {
    "id": "uuid",
    "label": "Tomato___Early_Blight",
    "crop": "Tomato",
    "condition": "Early Blight",
    "healthy": false,
    "confidence": 0.912,
    "predictions": [
      { "label": "Tomato___Early_Blight", "crop": "Tomato", "condition": "Early Blight", "healthy": false, "probability": 0.912 },
      { "label": "Tomato___Late_Blight", "crop": "Tomato", "condition": "Late Blight", "healthy": false, "probability": 0.043 }
    ],
    "guide": {
      "conditionType": "Fungal disease",
      "summary": "Early blight is a fungal disease ...",
      "symptoms": ["Dark brown spots with concentric rings on lower leaves", "..."],
      "spread": "The fungus survives in soil and debris ...",
      "management": ["...", "Confirm any chemical treatment, product choice and dose with a local agriculture officer."]
    },
    "explanation": {
      "title": "Tomato Early Blight – Quick Field Guide",
      "summary": "...",
      "sections": [
        { "heading": "What the leaf shows", "body": "..." },
        { "heading": "How it spreads", "body": "..." },
        { "heading": "Immediate remedies", "body": "..." },
        { "heading": "Medicine and how to use it", "body": "..." },
        { "heading": "Before you act", "body": "..." }
      ],
      "medicines": [
        {
          "name": "Mancozeb 75% WP",
          "type": "Fungicide",
          "purpose": "Protects leaves against early blight spread.",
          "howToUse": "Spray in the cool part of the day with full leaf coverage, use the dose printed on the label, follow the repeat interval and waiting period, and rotate modes of action.",
          "safety": "Wear gloves, a mask and full sleeves; keep away from water bodies and children."
        }
      ],
      "actions": ["..."],
      "translations": {
        "hi": {
          "title": "टमाटर अगेती झुलसा – त्वरित खेत गाइड",
          "summary": "...",
          "sections": [
            { "heading": "पत्ती क्या दिखाती है", "body": "..." },
            { "heading": "यह कैसे फैलता है", "body": "..." },
            { "heading": "तुरंत करने वाले उपाय", "body": "..." },
            { "heading": "दवा और उसका सही इस्तेमाल", "body": "..." },
            { "heading": "कदम उठाने से पहले", "body": "..." }
          ],
          "medicines": [
            { "purpose": "...", "howToUse": "...", "safety": "..." }
          ],
          "actions": ["..."]
        }
      },
      "source": "ai",
      "provider": "openai/gpt-oss-120b",
      "generatedAt": "2026-12-30T13:12:44.120Z"
    },
    "photo": {
      "available": true,
      "expiresAt": "2026-12-30T09:42:44.101Z",
      "remainingSeconds": 1800
    },
    "createdAt": "2026-12-30T09:12:44.101Z",
    "updatedAt": "2026-12-30T09:12:44.101Z"
  }
}
```

- `predictions` holds the top 5 classes sorted by probability; each item carries its parsed `crop`, `condition` and `healthy` flag.
- `guide` is assembled server-side from the bundled 76-class knowledge base (`conditionType`, `summary`, `symptoms[]`, `spread`, `management[]`). Healthy classes get a healthy-leaf guide.
- `photo` reports whether the leaf photo is still in the runtime cache, when it expires and the remaining TTL. The photo itself is never part of JSON responses and is never stored in PostgreSQL. `expiresAt` is `null` and `remainingSeconds` is `0` once cleared.
- `explanation` has the same base shape as other stages (`title`, `summary`, `sections[{heading, body}]`, `actions[]`, `translations.hi`, `source`, `provider`, `generatedAt`, optional `fallbackReason`) plus an optional `medicines[]` array for plant scans. Each medicine card is `{ name, type, purpose, howToUse, safety }`: `name` is an active ingredient with formulation (never a brand), `type` is one of `Fungicide`, `Bactericide`, `Insecticide` or `Bio-pesticide`, and no numeric dose is stored. Cards with banned active ingredients, numeric doses or unknown types are dropped server-side during parsing; at most 3 are kept and healthy leaves return no `medicines`. `translations.hi` mirrors the five English sections and actions in Hindi; when English `medicines[]` is non-empty, `translations.hi.medicines[]` has one item per card at the same index with Hindi `purpose`/`howToUse`/`safety` only (no `name`/`type`), and any Hindi numeric dose rejects the reply. When `source` is `rules`, `provider` is `"CropVeda AI agronomy rules"`, `medicines` is omitted in both languages, and the Hindi block still has the same five sections. Stage name: `plant_disease`. Scans saved before `translations.hi` existed return the old English-only `explanation`.

### POST `/api/plant-disease`

`multipart/form-data` with one file in the `image` field (JPG, PNG or WebP, max 5 MB). Camera captures and uploads arrive through the same field. Validation is identical to soil uploads: Sharp-decoded format check, at least 32 px, at most 12000 px per side and 50 MP; the image is rotated by EXIF, resized inside 1024×1024, flattened and re-encoded as JPEG (quality 88) before being written to `runtime/cache/analyses/<id>/leaf.jpg` (mode 0600). The sidecar runs inference on that cached file; the Node server generates the AI crop care guide (or rules fallback) and stores only results and the guide in `plant_disease_scans`.

**201** `{ "scan": <Scan DTO> }` with `photo.available: true` and `photo.remainingSeconds` up to `ARTIFACT_TTL_MINUTES * 60` (1800 by default). If the model, AI call or database write fails, the cache directory is removed and no rows are left behind.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | No session |
| 403 | `CSRF_TOKEN_INVALID` / `ORIGIN_NOT_ALLOWED` | Missing/wrong CSRF token or cross-site origin |
| 400 | `IMAGE_REQUIRED` | No file in the `image` field (`fields.image`) |
| 400 | `UNEXPECTED_UPLOAD` | Wrong field name or more than one file |
| 400 | `IMAGE_TOO_SMALL` / `IMAGE_TOO_LARGE` | Under 32 px or over 12000 px per side |
| 413 | `PAYLOAD_TOO_LARGE` | File larger than 5 MB (`UPLOAD_MAX_BYTES`) |
| 415 | `UNSUPPORTED_IMAGE` | Not a readable JPG, PNG or WebP |
| 429 | `RATE_LIMITED` | Analysis limiter (30 / 15 min per user) |
| 503 | `PLANT_MODEL_UNAVAILABLE` | Sidecar has no weights, labels or `timm`; nothing was saved |
| 503 | `ML_UNAVAILABLE` | Sidecar unreachable, timed out or returned an unexpected result |

### GET `/api/plant-disease/scans`

Paginated own scans, newest first. Query: `page` (integer ≥ 1, default 1), `limit` (integer 1–50, default 10). `Cache-Control: no-store`.

**200**
```json
{
  "items": [
    {
      "id": "uuid",
      "label": "Tomato___Early_Blight",
      "crop": "Tomato",
      "condition": "Early Blight",
      "healthy": false,
      "confidence": 0.912,
      "createdAt": "2026-12-30T09:12:44.101Z"
    }
  ],
  "page": 1,
  "limit": 10,
  "total": 1,
  "totalPages": 1
}
```
`totalPages` is `0` when `total` is `0`. Invalid `page`/`limit` → 400 `VALIDATION_ERROR` with `fields`.

### GET `/api/plant-disease/scans/:id`

**200** `{ "scan": <Scan DTO> }`, `Cache-Control: no-store`. Missing, malformed or foreign ID → 404 `SCAN_NOT_FOUND`.

### POST `/api/plant-disease/scans/:id/explanation`

No body required. Rebuilds the PII-free context from the stored scan (crop, condition, healthy flag, confidence, top-5 predictions and the bundled guide) and calls the AI service for stage `plant_disease` (trying each configured provider with failover), then updates `explanation`/`updated_at`. **200** `{ "scan": <Scan DTO> }`, `Cache-Control: no-store`. The call returns 200 with `source: "rules"`, no `medicines` and `fallbackReason` when every provider fails. Counts against the AI limiter (20 / 15 min per user → 429 `RATE_LIMITED`). Unknown/foreign ID → 404 `SCAN_NOT_FOUND`.

### GET `/api/plant-disease/scans/:id/photo`

Streams the cached normalized leaf JPEG. Requires ownership (`404 SCAN_NOT_FOUND` for foreign/unknown IDs). Response headers: `Content-Type: image/jpeg`, `Cache-Control: private, no-store, max-age=0`, `Content-Disposition: inline`. Once the cache entry expires, is deleted or is wiped by a restart the route returns 404 `PHOTO_EXPIRED` while the scan, bundled guide and AI crop care guide remain available.

### DELETE `/api/plant-disease/scans/:id`

Deletes the owned scan row and removes its runtime cache directory (photo included). **200** `{ "success": true }`. Unknown/foreign ID → 404 `SCAN_NOT_FOUND`.

---

## Weather

All weather routes require a signed-in session (`401 UNAUTHENTICATED` otherwise) and are rate-limited per user by the weather limiter (90 requests / 15 min → `429 RATE_LIMITED`). `POST /api/weather/explanation` also passes the AI limiter (20 / 15 min per user). Responses use `Cache-Control: no-store`.

The Google Weather API key stays on the server: the SPA only calls these `/api/weather/*` routes. Upstream data comes from Google Maps Platform Weather API v1 (`https://weather.googleapis.com/v1`) in metric units and English, with in-memory TTL caches per endpoint: current 10 min, hourly 30 min, daily 60 min, history 60 min, alerts 15 min, geocoding 24 h. `?fresh=1` bypasses the weather caches for that request. The town search uses the keyless Open-Meteo geocoder (`https://geocoding-api.open-meteo.com/v1/search`), India results first, deduplicated, max 8.

### GET `/api/weather`

Returns the overview for the saved farm location (`users.farm_context.weatherLocation`). Query: `?fresh=1` to bypass caches.

**200** when no Google Weather key is configured (setup state, not an error):
```json
{ "configured": false, "location": null, "weather": null }
```

**200** when configured but the user has not saved a farm location yet:
```json
{ "configured": true, "location": null, "suggestedQuery": "Nashik, Maharashtra", "weather": null }
```
`suggestedQuery` is the profile `location` text (if any), used to prefill the location search. It is `""` when empty.

**200** success:
```json
{
  "configured": true,
  "location": { "name": "Nashik, Maharashtra, India", "latitude": 19.9975, "longitude": 73.7898, "timezone": "Asia/Kolkata" },
  "weather": {
    "location": { "name": "Nashik, Maharashtra, India", "latitude": 19.9975, "longitude": 73.7898, "timezone": "Asia/Kolkata" },
    "current": { "...": "..." },
    "today": { "...": "..." },
    "hourly": [{ "...": "..." }],
    "daily": [{ "...": "..." }],
    "hourlyHistory": [{ "...": "..." }],
    "historySummary": { "...": "..." },
    "rainOutlook": { "...": "..." },
    "alerts": [],
    "alertsStatus": "ok | unsupported | unavailable",
    "advisories": [{ "id": "rain-expected", "category": "rain", "severity": "caution", "title": "...", "detail": "...", "action": "...", "window": "...", "titleHi": "...", "detailHi": "...", "actionHi": "...", "windowHi": "..." }],
    "dailyLog": [{ "...": "..." }],
    "units": { "temperature": "°C", "wind": "km/h", "rain": "mm", "pressure": "hPa", "visibility": "km" },
    "fetchedAt": "2026-12-29T16:50:06.931Z",
    "cached": false
  }
}
```

After a successful upstream load the server upserts one row per user, location key (`"<lat to 3 dp>,<lon to 3 dp>"`) and local date in `weather_daily_history`, then returns the latest 14 rows for that location as `weather.dailyLog` (newest first). A database failure in the daily log is logged and does not fail the weather response (`dailyLog` is returned as `[]`).

**Weather DTO**

| Field | Shape |
|---|---|
| `current` | `observedAt, isDaytime, timeZone, condition { type, text }, temperatureC, feelsLikeC, dewPointC, heatIndexC, windChillC, humidity, uvIndex, cloudCover, thunderstormProbability, pressureMb, visibilityKm, wind { speedKmh, gustKmh, degrees, cardinal, short, directionText }, precipitation { probabilityPercent, type, qpfMm, snowQpfMm }, past24h { minTempC, maxTempC, tempChangeC, rainMm, snowMm }` |
| `today` | `date, day, night` (each `{ condition, precipitation, wind, humidity, uvIndex, thunderstormProbability, cloudCover, iceThicknessMm }` or `null`), `maxTempC, minTempC, feelsLikeMaxC, feelsLikeMinC, maxHeatIndexC, precipProbability, precipMm, snowMm, precipType, humidity, uvIndexMax, thunderstormProbability, windSpeedMaxKmh, windGustMaxKmh, wind, sunrise, sunset, moonPhase` |
| `hourly[]` | Next 24 hours, chronological: `time, endTime, local { year, month, day, hours, minutes, utcOffsetSeconds }, date, isDaytime, condition { type, text }, temperatureC, feelsLikeC, dewPointC, heatIndexC, windChillC, wetBulbC, humidity, uvIndex, cloudCover, thunderstormProbability, pressureMb, visibilityKm, wind { ... }, precipitation { ... }` |
| `daily[]` | Up to 10 days: same aggregate fields as `today` (`date, day, night, maxTempC, minTempC, feelsLikeMaxC, feelsLikeMinC, maxHeatIndexC, precipProbability, precipMm, snowMm, precipType, humidity, uvIndexMax, thunderstormProbability, windSpeedMaxKmh, windGustMaxKmh, wind, sunrise, sunset, moonPhase`) |
| `hourlyHistory[]` | Past 24 hours, oldest first, same entry shape as `hourly[]` |
| `historySummary` | `hours, minTempC, maxTempC, avgTempC, avgHumidity, totalRainMm, maxWindKmh, maxGustKmh, maxUvIndex, maxPrecipProbability, rainHours, periodStart, periodEnd` |
| `rainOutlook` | Next 24 hours: `maxProbability, totalMm, rainHours, firstRain { index, time, local, probabilityPercent, mm }` or `null` |
| `alerts[]` | Official public alerts from Google: `id, eventType, title, severity, urgency, certainty, area, sender, onset, expires, description, instruction` |
| `alertsStatus` | `ok` — alerts returned; `unsupported` — Google returned 404 for alerts at this location (quietly treated as none); `unavailable` — alerts feed failed or timed out while the rest loaded |
| `advisories[]` | Up to 7 deterministic farmer advisories, sorted warning → caution → info: `{ id, category, severity, title, detail, action, window, titleHi, detailHi, actionHi, windowHi }` (`*Hi` are the Hindi versions of the same fields; empty string when not applicable). Categories: `rain, storm, heat, cold, wind, spray, irrigation, uv, disease, harvest, visibility`. Advisory IDs: `rain-expected, dry-window, spray-windy, spray-rain, spray-window, spray-breezy, irrigation-hold, irrigation-recent-rain, irrigation-high-demand, irrigation-check, heat-severe, heat-stress, frost-risk, cold-night, uv-very-high, thunderstorm-risk, strong-wind, fungal-risk, low-visibility` |
| `dailyLog[]` | Saved daily rows (max 14, newest first): `date, locationName, minTempC, maxTempC, avgHumidity, precipitationMm, maxWindKmh, maxUv, maxPrecipProbability, condition { type, text }, sunrise, sunset, updatedAt` |
| `fetchedAt`, `cached` | ISO timestamp of the overview build; `cached` is `true` when every primary feed came from an in-memory cache |

Degradation: if the optional history feed fails, the dashboard still loads with `hourlyHistory: []` and an empty summary. If the alerts feed fails, the dashboard loads with `alerts: []` and `alertsStatus: "unavailable"`. Only failures of the required feeds (`currentConditions`, `forecast/days`, `forecast/hours`) return an error.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | No session |
| 429 | `RATE_LIMITED` | Weather limiter (90 / 15 min per user) |
| 503 | `WEATHER_KEY_INVALID` | Google rejected the key (401/403 / `PERMISSION_DENIED` / `UNAUTHENTICATED`) |
| 503 | `WEATHER_BUSY` | Google returned 429 / quota exceeded |
| 503 | `WEATHER_UNAVAILABLE` | Network error, timeout (`WEATHER_TIMEOUT_MS`, default 12 s) or other upstream error |

### GET `/api/weather/search?q=`

Proxied town/city search for the location picker. `q` is required, trimmed, 2–80 characters, allowed characters letters/numbers/space `. , ' ( ) - /` (Unicode letters allowed).

**200**
```json
{
  "results": [
    {
      "name": "Nashik, Maharashtra, India",
      "place": "Nashik",
      "admin1": "Maharashtra",
      "country": "India",
      "countryCode": "IN",
      "latitude": 19.99727,
      "longitude": 73.79096,
      "timezone": "Asia/Kolkata"
    }
  ]
}
```
Max 8 results. Results are cached in memory for 24 h per query.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/short/too-long `q` or unsupported characters; `fields.q` explains |
| 503 | `WEATHER_NOT_CONFIGURED` | No Google Weather key configured (search is disabled with the rest of the weather feature) |
| 503 | `WEATHER_SEARCH_UNAVAILABLE` | Geocoder unreachable or returned an error |

### PUT `/api/weather/location`

Validates and saves the farm location in `users.farm_context.weatherLocation`. The saved key is `${latitude.toFixed(3)},${longitude.toFixed(3)}`; `timezone` falls back to `Asia/Kolkata` when missing or not a valid IANA name.

Strict body:
```json
{ "name": "Nashik, Maharashtra, India", "latitude": 19.9975, "longitude": 73.7898, "timezone": "Asia/Kolkata" }
```
- `name`: 2–160 chars, allowed characters letters/numbers/space `. , ' ( ) - /`.
- `latitude`: number −90…90; `longitude`: number −180…180.
- `timezone`: optional string ≤ 64 chars (validated as an IANA time zone).
- Unknown keys are rejected.

**200** `{ "location": { "name": "...", "latitude": 19.9975, "longitude": 73.7898, "timezone": "Asia/Kolkata" } }`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Invalid/missing field or unknown key (`fields` set) |
| 401 | `UNAUTHENTICATED` | No session |
| 403 | `CSRF_TOKEN_INVALID` | Missing/wrong `X-CSRF-Token` |
| 503 | `WEATHER_NOT_CONFIGURED` | No Google Weather key configured |

### POST `/api/weather/explanation`

Generates the plain-language weather field note for the saved location (also rate-limited by the AI limiter). No request body is required. Context sent to the AI provider is limited to the saved location label, the shaped weather values (current, today, next 24 h, history summary, rain outlook, next 3 days, advisories, official alert titles) and the latest recommended crop label if the user has one — never name, email, farm name or other PII.

**200**
```json
{
  "explanation": {
    "title": "Weather field note for Nashik, Maharashtra, India",
    "summary": "...",
    "sections": [{ "heading": "Weather right now", "body": "..." }],
    "actions": ["..."],
    "translations": { "hi": { "title": "नाशिक, महाराष्ट्र, भारत के लिए मौसम फील्ड नोट", "summary": "...", "sections": [{ "heading": "अभी का मौसम", "body": "..." }], "actions": ["..."] } },
    "source": "ai",
    "provider": "sarvam-105b",
    "generatedAt": "2026-12-29T16:50:13.865Z"
  }
}
```
`source` is `ai` or `rules`; on fallback `provider` is `"CropVeda AI agronomy rules"`, `fallbackReason` is one of `not_configured`, `timeout`, `invalid_response`, `provider_error`, and `translations.hi` is still present (built by the rules fallback). The note is not stored in the database; the page requests it again after the weather refreshes.

Weather responses also carry Hindi advisory text alongside English: each `advisories[]` item is `{ id, category, severity, title, detail, action, window, titleHi, detailHi, actionHi, windowHi }`. The API serves both languages together; the SPA chooses based on the app locale.

| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | No session |
| 409 | `WEATHER_LOCATION_REQUIRED` | No farm location saved yet |
| 429 | `RATE_LIMITED` | AI limiter (20 / 15 min per user) or weather limiter |
| 503 | `WEATHER_NOT_CONFIGURED` | No Google Weather key configured |
| 503 | `WEATHER_KEY_INVALID` / `WEATHER_BUSY` / `WEATHER_UNAVAILABLE` | Upstream weather feed failed while building the context |

---

## Mandi Bhav

The Mandi Bhav routes require a signed-in session (`401 UNAUTHENTICATED` otherwise), sit behind the mandi limiter (60 requests / 15 min per user → `429 RATE_LIMITED`) and the PostgreSQL daily mandi budget (`MANDI_USER_DAILY_LIMIT` default 200 per user, `MANDI_GLOBAL_DAILY_LIMIT` default 3000 across users). Responses use `Cache-Control: no-store`, set before any other handling. The data.gov.in key (`DATA_GOV_API_KEY`; legacy `CEDA_API_KEY` accepted only as a fallback) stays on the server, is sent only as the outbound `api-key` query parameter and is redacted from errors and logs; the SPA only calls `/api/mandi/overview`.

Prices come from **data.gov.in** — "Current Daily Price of Various Commodities from Various Markets (Mandi)", resource `9ef84268-d588-465a-a308-a864a43d0070` (`GET {DATA_GOV_BASE_URL}?api-key=…&format=json&limit=…&offset=…`, default `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070`), published by the Ministry of Agriculture and Farmers Welfare from Agmarknet. The feed publishes **only the current day's prices** (no historical range, no arrival quantities), so the service fetches the full feed (~9 pages of 1,000 / ~8,400 records in the live check) in one single-flight background refresh when the cache is missing or stale, aggregates it per state and All India into one daily snapshot, and stores it in PostgreSQL `mandi_price_cache` as `dgov:<ns>:meta` (TTL `MANDI_CACHE_TTL_MINUTES`, default 360 min) plus `dgov:<ns>:day:<YYYY-MM-DD>` (one snapshot per feed day, kept `max(cache TTL, MANDI_ARCHIVE_TTL_DAYS × 86400000)`; `MANDI_ARCHIVE_TTL_DAYS` default 30 days). A request waits at most ~1.5 s (`PROGRESS_WAIT_MS`) for an in-flight refresh and otherwise returns whatever is cached with `refreshing: true`; the page polls while `refreshing` is true. `availableDates` lists the fresh saved day keys that the calendar may open. A saved past day is served straight from its day row (no upstream wait); an unsaved past day returns 404 `MANDI_DATE_NOT_ARCHIVED`; a date after the feed anchor returns 400 `MANDI_DATE_AFTER_FEED`. Pagination is capped (`PAGE_LIMIT=1000`, `PAGE_CONCURRENCY=3`, `MAX_PAGES=40`, `MAX_RECORDS=40000`); HTTP 429 honours `Retry-After` (capped at 3600 s, default 5 min) and failed refreshes cool down 60 s. There is no hourly quota counter. The catalog is a fixed 25-item anaaj basket matching every anaaj-type commodity in the data.gov.in feed: 10 cereals & millets (`wheat`, `paddy`, `rice`, `maize`, `jowar`, `bajra`, `ragi`, `kodo`, `kutki`, `barley`), 9 pulses (`chana`, `tur`, `urad`, `moong`, `masur`, `matar`, `lobia`, `sem`, `guar`) and 6 oilseeds (`groundnut`, `mustard`, `soybean`, `til`, `sunflower`, `castor`). Each item ships with a local photo under `/grains/<id>.webp` (credits in the response and on the page) and English + local names; vegetables, fruits, spices and oils are excluded. `arrival` is always `null`.

### GET `/api/mandi/overview`

Query (strict; unknown keys are rejected):

| Param | Required | Notes |
|---|---|---|
| `state` | No | Integer 0–36; default `0` (All India). `1–36` are the states/UTs listed in `server/src/services/mandiCatalog.js` and mirrored in the SPA (for example 3 = Punjab, 9 = Uttar Pradesh, 27 = Maharashtra). |
| `date` | No | Calendar day `YYYY-MM-DD`, a real date on or after `2000-01-01`. Blank `date=` is treated as omitted. Omitted/blank returns the latest-available board (the feed anchor day). A date equal to the feed anchor day returns that day's current snapshot; a past date is served only from a fresh saved day snapshot (`dgov:<ns>:day:<date>`). An unsaved past date returns 404 `MANDI_DATE_NOT_ARCHIVED`; a date after the feed anchor returns 400 `MANDI_DATE_AFTER_FEED`. |

**200 when `DATA_GOV_API_KEY` (and legacy `CEDA_API_KEY`) is not configured** (setup state, not an error):
```json
{ "configured": false, "items": [] }
```

**200 when configured:**
```json
{
  "configured": true,
  "provider": "data-gov-in",
  "state": { "id": 0, "name": "All India" },
  "source": {
    "name": "data.gov.in",
    "priceNote": "Daily modal (most common) rate per quintal in rupees from the Ministry of Agriculture and Farmers Welfare (Agmarknet) on data.gov.in."
  },
  "categories": [
    { "id": "cereals", "label": "Cereals & millets", "localLabel": "Anaaj" },
    { "id": "pulses", "label": "Pulses", "localLabel": "Dals" },
    { "id": "oilseeds", "label": "Oilseeds", "localLabel": "Telhan" }
  ],
  "selectedDate": null,
  "feedAnchorDate": "2027-01-01",
  "availableDates": ["2027-01-01"],
  "dataAsOf": "2027-01-01",
  "fetchedAt": "2027-01-01T12:40:00.000Z",
  "stale": false,
  "partial": false,
  "refreshing": false,
  "notice": null,
  "items": [
    {
      "id": "wheat",
      "name": "Wheat",
      "localName": "Gehun",
      "category": "cereals",
      "image": "/grains/wheat.webp",
      "imageAlt": "Close-up of wheat grains",
      "credit": { "author": "zandland", "license": "CC BY-SA 3.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/", "sourceUrl": "https://commons.wikimedia.org/wiki/File:Wheatberries.jpg" },
      "status": "ok",
      "stale": false,
      "price": { "modal": 2916.2, "min": 1950, "max": 9200, "date": "2027-01-01" },
      "arrival": null
    }
  ]
}
```

Values above are illustrative; real numbers come from the saved data.gov.in snapshots (the example price is the All India wheat aggregate from the 2027-01-01 live check). `items` always contains all 25 catalog entries in catalog order, including items with no rate; each has `arrival: null` and no `commodityId`. Prices aggregate the latest `arrival_date` rows per state (or All India) and catalog item: `modal` is the rounded average of modal prices across mandis, `min` the lowest min, `max` the highest max; whole-grain forms are preferred over split/dal forms when both appear. For a saved past day (`?state=3&date=2026-12-31`), `selectedDate` is `"2026-12-31"`, every priced item has `price.date === "2026-12-31"` (the day's newest `arrival_date`), `dataAsOf` is `"2026-12-31"` or `null` when the saved day had no matching trade (all items `status: "empty"`), and `fetchedAt` is that day snapshot's write time. `availableDates` is the sorted list of fresh saved day keys.

| Field | Shape / meaning |
|---|---|
| `configured` | `true` for a live overview |
| `provider` | `"data-gov-in"` |
| `state` | `{ id, name }` for the requested state id |
| `source` | `{ name: "data.gov.in", priceNote }` |
| `categories` | The three category descriptors (`cereals`, `pulses`, `oilseeds`) |
| `selectedDate` | `null` on the latest-available board, or `YYYY-MM-DD` for a dated request |
| `feedAnchorDate` | Feed anchor date (`YYYY-MM-DD`) — the newest `arrival_date` in the saved feed metadata (or newest available saved day when meta is missing), else `null` |
| `availableDates` | Sorted `YYYY-MM-DD` list of fresh saved day snapshots (the latest feed day and days saved earlier); the calendar only enables these plus `feedAnchorDate` |
| `dataAsOf` | Newest price date (`YYYY-MM-DD`) across the state's items with a price, or `null` when none has a rate yet. This is the date of the latest available data.gov.in rows, not today's date |
| `fetchedAt` | ISO timestamp of the cache write for the displayed snapshot (day row for dated/current-day boards, meta otherwise), or `null` |
| `stale` | `true` when the displayed snapshot or feed metadata is not fresh / a refresh failed / a refresh is still running |
| `partial` | `true` when at least one catalog item has `status: "unavailable"` (not cached yet or refresh failed) |
| `refreshing` | `true` while a background refresh is in flight (or a loading board is returned); the UI polls about every 3 s |
| `notice` | `null` or a plain-language server notice about ongoing load, saved prices while refreshing, busy feed with retry minutes, key rejection or feed outage (see `server/src/services/mandi.js`) |
| `items[].status` | `ok` (has price), `empty` (snapshot has no trade rows for this item/state) or `unavailable` (not cached yet) |
| `items[].stale` | `true` when the displayed snapshot is stale |
| `items[].price` | `ok` only: `{ modal, min, max, date }` in ₹ per quintal (100 kg); `null` otherwise |
| `items[].arrival` | Always `null` (data.gov.in publishes no arrival quantities) |
| `items[].image`, `imageAlt`, `credit` | Local static photo path, alt text and attribution metadata |

All Mandi API values, including item/state names and `notice` text, are English/canonical. The SPA translates catalogue labels, local names, states, photo alt text, static notices and known server notices (`web/src/i18n/hi/mandi.js`, `web/src/i18n/server.js`) when the app language is Hindi; the API itself has no language parameter.

When nothing at all is cached for the state (or day) and a refresh is in flight, the route returns 200 with `dataAsOf: null`, `fetchedAt: null`, `partial: true`, `refreshing: true`, an "Fetching the latest mandi rates for {state} from data.gov.in. Cards fill in as each anaaj arrives." (or dated "Fetching mandi rates for {state} on {date} from data.gov.in. Cards fill in as each anaaj arrives.") notice and all items `unavailable`; the SPA shows skeletons and polls. When nothing is cached and no refresh can run it returns a 503 below. Refreshing never bypasses the cache or validation.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `state` is not an integer 0–36, `date` is not a real `YYYY-MM-DD` date on or after `2000-01-01`, or an unknown/duplicate query key is present (`fields` explains; date errors use `fields.date = "Choose a valid date."`) |
| 400 | `MANDI_DATE_AFTER_FEED` | `date` is newer than the feed anchor. Message: `Mandi rates are only available up to YYYY-MM-DD. Choose that date or an earlier day.`; `fields.date = "Choose a date on or before YYYY-MM-DD."` (exposed). No upstream call is made |
| 401 | `UNAUTHENTICATED` | No session |
| 404 | `MANDI_DATE_NOT_ARCHIVED` | `date` is earlier than the feed anchor and no fresh saved day snapshot exists for it. Exposed message: `Mandi rates for YYYY-MM-DD were not saved. data.gov.in publishes only the current day's prices, so pick the latest available day or a day already saved on this board.` |
| 429 | `RATE_LIMITED` | Mandi limiter (60 / 15 min per user) or the daily mandi budget (`MANDI_USER_DAILY_LIMIT` default 200 / `MANDI_GLOBAL_DAILY_LIMIT` default 3000) |
| 503 | `MANDI_BUSY` | data.gov.in returned HTTP 429 and nothing is cached for the requested board. Curated message with wait time, e.g. `The data.gov.in mandi price feed is busy right now. Please try again in about 5 minutes.` (exposed) |
| 503 | `MANDI_KEY_INVALID` | data.gov.in rejected the server key (401/403, or a 400 auth/key rejection) and nothing is cached (exposed: `The data.gov.in API key was rejected. Check DATA_GOV_API_KEY on the server.`; names the env variable, never its value) |
| 503 | `MANDI_UNAVAILABLE` | data.gov.in timed out, was unreachable, returned an error/unexpected payload, an empty feed, or a dataset above the pagination/record caps, with nothing cached (exposed: `Mandi prices are not available right now. Please try again shortly.`) |
| 503 | `MANDI_NOT_CONFIGURED` | Service-level unconfigured error (the route normally answers 200 `{ configured: false, items: [] }` before this can occur) |

If cached data exists for the state (or day), upstream problems do not produce a 503: the route returns 200 with `stale`/`partial` flags and a notice instead, e.g. `Showing the last saved prices for this state while fresh rates load from data.gov.in.`, `The data.gov.in mandi price feed is busy right now. Showing the last saved prices for 2027-01-01; refresh again in about 5 minutes.` or `Showing the last saved prices for this state. The live data.gov.in feed could not be reached just now; saved rates remain available.` The sale basket has no API — it lives only in the browser (`localStorage` key `cropveda.mandiBasket.v1`, item ids and quintal quantities only) and line/estimated values are computed client-side from the modal rates in this response. No order, payment or trader contact exists.

---

## Frontend routes (served by Express)

| Path | Page |
|---|---|
| `/login` | Sign in (redirects to `/` when signed in) |
| `/signup` | Create account (same form as Login in registration mode) |
| `/` | Public landing page when signed out; Overview dashboard when signed in |
| `/soil` | Soil Health Type; `?a=<id>` opens a specific analysis, `?new=1` forces a fresh upload |
| `/crop` | Crop Recommendation; needs an analysis with a soil result (`?a=<id>` or active fallback) |
| `/fertilizer` | Fertilizer Recommendation & Deficiency Check; needs an analysis with a crop result |
| `/plant-disease` | Plant Disease Detection: camera/upload leaf scan, latest scan actions and recent scans; `?s=<id>` opens a saved scan |
| `/weather` | Farm weather dashboard, advisories, history and field note; shows setup/location steps when unconfigured or no location saved |
| `/mandi` | Mandi Bhav: 25-item anaaj price board with local photos, state filter, saved-days date calendar (latest feed day + saved days only), category tabs/search, data-as-of snapshot banner and the estimate-only sale basket; shows setup steps when `DATA_GOV_API_KEY` is missing |
| `/history` | Paginated own analyses, reopen/delete |
| `/settings` | Farmer profile, voice/report language and app display language (EN/हिं) |
| `/api/*` unknown | 404 JSON error, never the SPA |

Assets under `/assets/*` are served with `Cache-Control: public, max-age=31536000, immutable`; other static files and `index.html` use `no-cache`. All other non-API `GET` requests that accept HTML receive `index.html` with `no-cache`.

## Sidecar internal API (not public)

The Python sidecar on `127.0.0.1:5055` is only called by the Node server with `X-Internal-Token: <ML_INTERNAL_TOKEN>`. Endpoints: `GET /health`, `GET /meta`, `POST /soil { image_path, output_dir }`, `POST /crop { features }`, `POST /fertilizer { features, output_dir }`, `POST /plant-disease { image_path }`, `POST /report { data, output_path }`, `POST /voice { text, language }`. Paths are checked to stay inside the runtime cache directory. `GET /health` and `GET /meta` include `plantDiseaseAvailable` (weights, labels file and `timm` present); `POST /plant-disease` returns `{ label, classId, confidence, predictions[5], classCount: 76 }` or 503 `PLANT_MODEL_UNAVAILABLE`. Do not expose this port publicly.
