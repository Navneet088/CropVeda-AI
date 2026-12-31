# Feature: Analysis Flow (Soil → Crop → Fertilizer)

## Purpose

Turns a soil photo and field readings into practical guidance in three saved steps. Each step is its own page with its own AI explanation, so a farmer can stop after any step, revisit an earlier one, or re-run a later step without redoing the whole form.

1. **Soil Health Type** — soil photo → soil class, confidence, class probabilities, Grad-CAM overlay.
2. **Crop Recommendation** — N, P, K, temperature, humidity, pH, rainfall → top 5 crops.
3. **Fertilizer & Deficiency Check** — 19 field/season inputs → fertilizer, confidence, SHAP drivers, seven-parameter health score and deficiencies.

The trained Python models and their preprocessing are the legacy modules under `backend/inference/`, called through the local Flask sidecar (`ml_service/server.py`). See [explainability.md](explainability.md) for Grad-CAM/SHAP and the AI service, [soil-health-scoring.md](soil-health-scoring.md) for thresholds, [soil-health-report.md](soil-health-report.md) for PDF, [voice-report.md](voice-report.md) for audio, and [history.md](history.md) for reopening/deleting analyses.

## How it works

### Step 1 — Soil Health Type (`/soil`)

1. The user chooses a JPG/PNG/WebP photo (drag-and-drop, file picker, or mobile camera capture via the shared `CameraCapture` modal and `getUserMedia`). The frontend checks type and size against `config.maxUploadBytes` before uploading.
2. `POST /api/analyses` (multipart `image`) passes `requireAuth`, the per-user analysis rate limiter and `multer` memory upload (1 file, ≤ 5 MB default).
3. `sharp` decodes the buffer with `failOn: 'error'` and a 50 MP pixel cap, accepts only real `jpeg`/`png`/`webp` content, rejects images under 32 px or over 12000 px per side, rotates by EXIF, resizes inside 1024×1024 without enlarging, flattens transparency onto white and re-encodes JPEG at quality 88. Filename, client MIME type and metadata (including EXIF/GPS) are discarded.
4. The Node server creates a UUID analysis ID, `cache.ensureDir(id)` (mode 0700), writes `soil.jpg` (mode 0600), and calls the sidecar `POST /soil { image_path, output_dir }` using `X-Internal-Token`. The sidecar runs the existing ResNet18 classifier and Grad-CAM helper, writing `gradcam.jpg` to the same directory, and returns soil type, confidence, class id and class probabilities.
5. The AI service generates the soil stage explanation (soil type, confidence, probabilities, static soil notes — no PII).
6. A row is inserted into `analyses` with `status='draft'`, `soil_result` and `soil_explanation`. If any step fails, the cache directory is removed and no row is saved.
7. The page shows the soil type, confidence, probability bars, Grad-CAM overlay (with a compare slider between original photo and heatmap, both served through authenticated artifact URLs), the explanation, and a link to the Crop step.

### Step 2 — Crop Recommendation (`/crop`)

1. `/crop` resolves the analysis from `?a=<id>` or falls back to the active analysis (`GET /api/analyses/active`). Without a soil result the page shows a gate linking to `/soil`.
2. Inputs: seven numbers (N, P, K, temperature, humidity, pH, rainfall) with client-side range checks and Zod validation on the server. Values from the analysis or the saved `farm_context.cropInputs` are prefilled.
3. `POST /api/analyses/:id/crop` calls the sidecar `POST /crop { features }`, keeps the top five crops with labels and probabilities, and stores the top pick and confidence.
4. The AI explanation for the crop stage is generated and stored. The DB update also clears any previous fertilizer result (its inputs depend on the crop step) and removes `shap.png` and `report.pdf` from the cache.
5. The inputs are remembered in `users.farm_context.cropInputs` for the next test. The page shows the top pick, five probability bars, the explanation, and links to the Fertilizer step.

### Step 3 — Fertilizer Recommendation & Deficiency Check (`/fertilizer`)

1. `/fertilizer` resolves the analysis the same way; without a crop result it shows a gate linking to `/crop`.
2. A 19-field form grouped as Soil condition (5), Nutrients & weather (6, prefilled from the crop step), Crop & season (6 selects), Last season (2). Client-side validation highlights errors and focuses the first one; Zod validates the same ranges and exact categorical vocabularies on the server.
3. `POST /api/analyses/:id/fertilizer` builds the 19-feature vector in model order (`fertilizerFeatureVector`), calls sidecar `POST /fertilizer { features, output_dir }`, which writes `shap.png` and returns the fertilizer, confidence, top fertilizers and top SHAP features.
4. The Node server computes the seven-parameter health check (`checkSoilHealth`) from the same inputs and stores it inside `fertilizer_result.health`; it also writes `health_score` and `health_status` columns and marks the analysis `complete` with `completed_at`.
5. The fertilizer AI explanation is generated and stored; inputs are saved to `users.farm_context.fertilizerInputs`.
6. The page shows the recommended fertilizer, confidence, class probabilities, the health gauge and parameter table with deficiency labels, the SHAP chart (lazy-loaded; shows an expired placeholder after cache expiry) and top feature list, the explanation, plus actions: download PDF report, play voice summary (language selector defaulting to the profile's preferred language), and start a new test.

## Files involved

| File | Role |
|---|---|
| `server/src/routes/analyses.js` | Upload normalisation, stage endpoints, AI calls, DB writes, cache operations, report, voice |
| `server/src/services/mlClient.js` | Sidecar HTTP client with timeouts and error mapping |
| `server/src/services/artifactCache.js` | Runtime cache directory/TTL management |
| `server/src/services/soilHealth.js` | Health scoring (1:1 port of legacy logic) |
| `server/src/services/options.js` | Vocabularies, labels, fertilizer feature order |
| `server/src/services/ai.js`, `agronomyKnowledge.js` | Stage explanations and rules fallback |
| `server/src/validation.js` | Strict Zod schemas for crop and fertilizer inputs |
| `ml_service/server.py` | Flask sidecar wrapping `backend/inference/*` and legacy report/voice helpers |
| `web/src/pages/SoilPage.jsx`, `CropPage.jsx`, `FertilizerPage.jsx` | Stage UIs, validation, prefill, results |
| `web/src/components/UploadPanel.jsx` | File picker, drag-and-drop, camera capture, client checks |
| `web/src/components/Artifacts.jsx` | `GradCamViewer` with slider and `ArtifactImage` with expiry fallback |
| `web/src/components/ExplanationPanel.jsx` | Explanation display and "Rewrite note" action |
| `web/src/components/StepRail.jsx` | Soil → Crop → Fertilizer progress rail |
| `web/src/hooks/useActiveAnalysis.js` | Resolves `?a=` or active analysis and reloads |
| `web/src/lib/constants.js`, `format.js`, `validation.js` | Mirror of server vocabularies/ranges and display helpers |

## How to use it

1. Open <http://127.0.0.1:4000> and sign in or create an account.
2. On Overview choose **Start a soil test** (or go to `/soil`), add a photo and wait for the soil result.
3. Continue to **Crop recommendation**, enter the seven readings and submit.
4. Continue to **Fertilizer & deficiency check**, complete the 19 fields and submit.
5. Use **Download PDF report**, **Play voice summary**, **Rewrite note**, or **Start a new test** from the pages.

Example API calls (after login; `TOKEN` is the `csrfToken` from `GET /api/auth/session` or the login response):

```bash
curl -b cookies.txt -c cookies.txt -H "X-CSRF-Token: $TOKEN" \
  -F "image=@soil-photo.jpg" http://127.0.0.1:4000/api/analyses

curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"nitrogen":90,"phosphorus":42,"potassium":43,"temperature":25,"humidity":70,"ph":6.5,"rainfall":200}' \
  http://127.0.0.1:4000/api/analyses/<id>/crop

curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"soilType":"Loamy","soilPh":6.8,"moisture":50,"organicCarbon":0.8,"electricalConductivity":1.2,"nitrogen":90,"phosphorus":42,"potassium":43,"temperature":25,"humidity":70,"rainfall":180,"cropType":"Rice","growthStage":"Vegetative","season":"Kharif","irrigationType":"Rainfed","previousCrop":"Wheat","region":"North","fertilizerUsedLastSeason":120,"yieldLastSeason":4.5}' \
  http://127.0.0.1:4000/api/analyses/<id>/fertilizer
```

Verified end-to-end on 2026-12-29 in a real browser against the live sidecar and Sarvam AI:

- soil photo → `Cinder Soil` (100.0%), Grad-CAM overlay served and slider worked.
- crop inputs above → `Rice 54.0%`, `Jute 46.0%`.
- fertilizer inputs above → `MOP 32.3%`, health `Good · 79.3/100`, deficiencies Nitrogen and Potassium, SHAP chart rendered (1485×881).
- All three stages returned `source: "ai"` (`sarvam-105b`); a fertilizer retry path was also observed live (first call fell back to rules, "Rewrite note" succeeded with AI).

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL`, `SESSION_SECRET`, `ML_INTERNAL_TOKEN` | Yes | Identical to the server configuration; `ML_INTERNAL_TOKEN` is also passed to the sidecar |
| `UPLOAD_MAX_BYTES` | No | Upload size limit (default 5242880) |
| `ARTIFACT_TTL_MINUTES` | No | Runtime image/PDF lifetime (default 30) |
| `ML_SERVICE_AUTOSTART`, `ML_SERVICE_URL`, `ML_SERVICE_PORT`, `PYTHON_BIN` | No | Sidecar connection/launch |
| `SARVAM_API_KEY` / `LLM_API_KEY` | No | AI explanations; without a key, rules explanations are stored |

Model files must exist in `models/`; the sidecar fails to start without them.

## Errors and edge cases

| Situation | Behaviour |
|---|---|
| No file / wrong field / multiple files | 400 `IMAGE_REQUIRED` / `UNEXPECTED_UPLOAD`; inline message near the uploader |
| File above limit | 413 `PAYLOAD_TOO_LARGE` |
| Not a real image or unsupported format (e.g. PDF, GIF, SVG) | 415 `UNSUPPORTED_IMAGE` |
| Image < 32 px or > 12000 px per side | 400 `IMAGE_TOO_SMALL` / `IMAGE_TOO_LARGE` |
| Sidecar down or model error | 503 `ML_UNAVAILABLE`; cache directory removed; no partial row |
| Crop/fertilizer called before its prerequisite | 409 `SOIL_STEP_REQUIRED` / `CROP_STEP_REQUIRED` |
| Invalid or unknown input keys / categories | 400 `VALIDATION_ERROR` with `fields` |
| Not signed in | 401 `UNAUTHENTICATED` (SPA redirects to `/login`) |
| Another user's analysis ID | 404 `ANALYSIS_NOT_FOUND` |
| Rate limit exceeded | 429 `RATE_LIMITED` |
| Image expired / server restarted | Result pages still render; Grad-CAM/SHAP show an "no longer available" placeholder; report and voice still work |
| Re-running crop after fertilizer | Fertilizer stage is cleared and stale SHAP/report files removed |
| Camera permission denied or unavailable | Upload panel explains the problem; file picker remains available |
| AI provider fails or returns bad JSON | Stage still succeeds with a rules explanation (`source: "rules"`, `fallbackReason`) |

## Tests

```bash
npm test          # 153 Node tests, including upload validation and the full three-stage flow
npm run test:py   # 23 Python tests for retained model, plant wrapper, report and voice helpers
```

Node coverage (`server/test/api.test.js`): missing/oversized/non-image/tiny uploads, soil upload + cache-only storage, crop validation and top-five output, fertilizer prerequisite, fertilizer + health + SHAP, crop re-run reset, delete cleanup, owner-only artifacts, auth/CSRF/rate limits. Sidecar ML calls are stubbed in Node tests; `npm run test:py` covers the retained inference/report/voice helpers. Not automated: real browser camera capture, visual layout (checked manually / screenshots), live AI provider output quality.

## Known limits and next steps

- Synchronous stage requests: soil runs the image model + Grad-CAM + AI explanation in one request; first call after a restart is slower while the sidecar warms up.
- Runtime images are local and expire; there is no persistent image store by design.
- Uploaded file names, EXIF data and client MIME types are intentionally not preserved.
- The sidecar is single-process; a crash requires a Node restart to respawn it.
- Model files and categorical vocabularies are coupled; retraining the OrdinalEncoder means updating `server/src/services/options.js` and `web/src/lib/constants.js` (or serving vocabularies from `/api/meta`).
