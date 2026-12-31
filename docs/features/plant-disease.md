# Feature: Plant Disease Detection

## Purpose

Lets a signed-in farmer or field adviser photograph or upload a single crop leaf and get a fast second opinion: which crop the leaf belongs to, whether it looks healthy or shows a disease, how confident the model is, the five closest matches, a plain-language guide for that condition, and an automatically written AI crop care guide. The guide explains the problem and the harm if ignored, how it spreads, immediate low-cost remedies, which medicine (active ingredient) to use and how to use it safely, with medicine cards and a decision-aid reminder. Scans are saved privately per user; the leaf photo itself is only kept in the runtime cache and disappears after the TTL or a server restart, while the result, guide and AI crop guide stay in history.

## Model and labels

| Item | Value |
|---|---|
| Source | `plant-disease/plant_disease.ipynb` (training notebook, not executed at runtime) |
| Weights | `plant-disease/best_indian_crop_disease_effnetb2.pth` (~30 MB) |
| Labels | `plant-disease/class_labels.json` — 76 classes (`Crop___Condition`), 18 crops |
| Architecture | `timm` `tf_efficientnet_b2.ns_jft_in1k`, `num_classes=76`, `drop_rate=0.3` |
| Input transform | `Resize((260, 260))`, ImageNet mean/std, eval mode under a lock |
| Reported accuracy | 98.1% validation accuracy in the notebook |
| Crops covered | Apple, Bell Pepper, Blueberry, Cherry, Cotton, Grape, Maize, Orange, Peach, Potato, Raspberry, Rice, Soybean, Squash, Strawberry, Sugarcane, Tomato, Wheat |
| Python wrapper | `backend/inference/plant_disease_model.py` → `is_available()`, `class_names()`, `predict_plant_disease_image(path)` |
| Sidecar endpoint | `POST /plant-disease { image_path }` (loopback + `X-Internal-Token`) |

`predict_plant_disease_image` returns `{ label, classId, confidence, predictions[top 5], classCount }`. Each prediction is `{ label, probability }`; the Node route parses each label with `parsePlantDiseaseLabel()` into `crop`, `condition` (underscores → spaces) and `healthy` (`*___Healthy`), and keeps probabilities sorted.

The model loads lazily on the first leaf scan, so the sidecar still starts for soil/crop/fertilizer when `timm`, the weights or `class_labels.json` are missing. `/health` and `/meta` expose `plantDiseaseAvailable`; a leaf scan in that state returns 503 `PLANT_MODEL_UNAVAILABLE`.

### Python dependency

The sidecar needs [`timm`](https://github.com/huggingface/pytorch-image-models) in addition to the existing packages:

```bash
pip install timm
```

`pip install timm` was run in the project environment (timm 1.0.32 with torch 2.12.1+cpu). Without `timm`, only the plant disease endpoint is unavailable; soil, crop, fertilizer, report and voice keep working.

`plant-disease/last_checkpoint.pth` (~94 MB) is a leftover training artifact and is not used at runtime. `plant-disease/plant_disease.ipynb` contains a plaintext Kaggle API token in its first cell — treat that token as compromised, revoke/rotate it on Kaggle and remove it from the notebook before sharing; the app never reads the notebook.

## How it works

1. **Page** — `GET /plant-disease` serves the SPA; `PlantDiseasePage.jsx` (`/plant-disease`) shows an upload view (`UploadPanel` configured with leaf copy) with **Take photo** and **Choose a photo** actions and a right-hand recent-scans list. `?s=<scanId>` opens a saved scan.
2. **Camera capture** — `CameraCapture.jsx` is a shared modal used by soil and leaf pages. It checks `window.isSecureContext` (camera needs HTTPS or `localhost`), calls `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })`, lets the user switch camera, captures a still to a canvas and returns a JPEG File. Permission denial, missing devices, insecure context and unsupported browsers each show a specific message, and uploading a file remains available.
3. **Upload** — `POST /api/plant-disease` is `multipart/form-data` with one `image` field (JPG, PNG or WebP, ≤ 5 MB). The route sits behind `requireAuth`, the per-user analysis limiter (30 / 15 min) and `multer` memory storage, then runs the shared `normalizeUpload()` from `server/src/services/imageUpload.js`: Sharp decodes the bytes (MIME is taken from the decoded content, never from the client header), rejects images under 32 px, over 12,000 px per side or over 50 MP, applies EXIF rotation, resizes inside 1024×1024, flattens to JPEG quality 88 and strips metadata.
4. **Runtime cache + inference** — the normalized JPEG is written to `runtime/cache/analyses/<scanId>/leaf.jpg` (mode 0600) and the Node server calls the sidecar `POST /plant-disease { image_path }`. The sidecar verifies the path is inside `SOIL_CACHE_DIR` and exists. Inference runs under a lock on CPU or CUDA with `torch.inference_mode()`. The scan ID is generated before inference so the cache directory and the future database row share the same UUID.
5. **Knowledge base + AI crop care guide** — `server/src/services/plantDiseaseKnowledge.js` loads the 76 labels, parses each into `{ label, crop, condition, healthy }` and holds a hand-written guide for every label (`conditionType`, `summary`, `symptoms[]`, `spread`, `management[]`, plus a "confirm any chemical treatment with a local agriculture officer" line). The bundled guide content is English-only; its type chip, headings and labels are translated in the UI and a Hindi notice says the bundled guide is in English while the AI crop care guide below is bilingual. For the top label, the route builds the PII-free `plant_disease` AI context (crop, condition, healthy, confidence, top 5, guide) and automatically calls `services/ai.js`, which asks the configured LLM (Groq, Gemini, Sarvam, or a custom OpenAI-compatible endpoint; next provider on timeout/error/invalid JSON) for five sections — what the leaf shows and the harm if ignored, how it spreads, immediate remedies, medicine and how to use it, before you act — plus optional `medicines[]` cards (active ingredient + formulation, type, purpose, how to use, safety). The same reply must include `translations.hi`: the five Hindi sections/actions and index-aligned `medicines[]` items translating only `purpose`, `howToUse` and `safety` (the active-ingredient `name` and `type` stay English). The prompt forbids brand names, banned pesticides, tank-mix recipes and numeric doses; the parser drops cards with banned active ingredients, numeric doses or unknown types and caps at 3, and rejects (corrective retry → next provider → rules) a reply whose Hindi block is missing or malformed, including any Hindi numeric dose. For a healthy leaf it asks for no medicine cards. With no provider key or when every provider fails, `plantDiseaseRules()` plus `buildHindiRules('plant_disease', …)` in `aiHindi.js` generate a deterministic bilingual five-section guide from the same facts with no medicine names (source `rules`, with `fallbackReason`), telling the farmer to ask a local officer and follow the product label.
6. **Persistence** — the result row is inserted into `plant_disease_scans` (`id`, `user_id`, `label`, `crop`, `condition`, `healthy`, `confidence`, `predictions` JSONB, `explanation` JSONB). **No image column, no path, no base64.** The bundled guide is not stored; it is looked up by label at read time. The AI crop guide (including any medicine cards) is stored in `explanation`. If the sidecar, database write or anything after the cache directory is created fails, the cache directory is removed and no row is saved.
7. **Response** — `plantScanDto()` returns `{ scan: { id, label, crop, condition, healthy, confidence, predictions, guide, explanation, photo: { available, expiresAt, remainingSeconds }, createdAt, updatedAt } }`. `photo` comes from `cache.fileStatus(id, 'leaf')`; the image bytes are never embedded in JSON. All `/api/plant-disease*` responses send `Cache-Control: no-store`.
8. **Opening a scan** — `GET /api/plant-disease/scans/:id` returns the same DTO for its owner. Malformed, unknown or foreign IDs all return 404 `SCAN_NOT_FOUND`. `GET /api/plant-disease/scans?page&limit` lists summaries (`id`, `label`, `crop`, `condition`, `healthy`, `confidence`, `createdAt`) newest first, `limit` 1–50 (default 10).
9. **Photo while cached** — `GET /api/plant-disease/scans/:id/photo` first checks ownership in the database, then streams `leaf.jpg` from the cache with `Cache-Control: private, no-store, max-age=0` and `Content-Disposition: inline`. When the entry has expired, been deleted or wiped by restart it returns 404 `PHOTO_EXPIRED`; the page shows a "photo cleared" placeholder with the note that the photo is kept only briefly and never stored in the database. `LeafPhoto` re-checks the local countdown and refreshes the scan when `remainingSeconds` reaches zero so the placeholder appears without a manual reload.
10. **Regenerate guide** — `POST /api/plant-disease/scans/:id/explanation` (AI limiter 20 / 15 min) rebuilds the context from the stored row and bundled guide, regenerates the bilingual AI crop guide (and medicine cards) and updates `explanation`/`updated_at`. Provider failure still returns 200 with a bilingual `source: "rules"` guide.
11. **Delete** — `DELETE /api/plant-disease/scans/:id` removes the owned row and its cache directory (photo included), confirmed in the UI via `ConfirmAction`.
12. **Result view** — verdict badge (`Healthy leaf` with a shield icon or `Disease detected` with an alert icon), crop name, condition, confidence bar, top-5 `ProbabilityBars`, `LeafPhoto`, the `GuideCard` (type chip, summary, symptoms, how it spreads, numbered management steps, local-officer note, and a "Only the crop and condition above are based on your photo; this guide is general" line; in Hindi the headings/labels are translated, the bundled English content is shown as-is with a notice that the AI crop care guide below is bilingual) and the `ExplanationPanel` rendered as **AI crop care guide** with **Read in both languages** and **Regenerate guide**: title, summary, five sections, medicine cards (name + translated type chip, what it does, how to use, safety and the "active ingredients only / follow the label" note), next steps and a footnote that the guide is decision support, not a prescription. **Read in both languages** (shared `cropveda.explainBoth` state) shows the active language first and the other language below with `HINDI`/`ENGLISH` chips; medicine cards keep the English active-ingredient `name` and translate `purpose`/`howToUse`/`safety`; older scans without `translations.hi` show English with a notice to tap **Regenerate guide** and the bilingual button is disabled. All page labels, class/condition names, confidence text and statuses switch with the app's EN/हिं toggle (`web/src/i18n/hi/plant.js`, `hi/common.js` medicine type aliases).

Entry points: sidebar **Plant disease** (leaf icon, between Fertilizer check and History), the Overview **Leaf check** card (`plant-peek`), the History page **Leaf scans** button, and the in-page recent scans list.

## Files involved

| File | Role |
|---|---|
| `plant-disease/best_indian_crop_disease_effnetb2.pth` | Trained EfficientNet-B2 weights |
| `plant-disease/class_labels.json` | Ordered 76 class labels (index = class ID) |
| `backend/inference/plant_disease_model.py` | Lazy model loader, label reader, inference + top-5 |
| `ml_service/server.py` | `POST /plant-disease`, `plantDiseaseAvailable` in `/health` and `/meta` |
| `server/src/services/plantDiseaseKnowledge.js` | Label parsing, 18-crop list, per-label guides |
| `server/src/services/plantScanMapper.js` | `SCAN_COLUMNS`, `plantScanDto`, `plantScanSummaryDto` |
| `server/src/services/imageUpload.js` | Shared Sharp upload validation/normalisation |
| `server/src/routes/plantDisease.js` | Six `/api/plant-disease*` endpoints |
| `server/src/config.js` | AI provider keys/models and `getAiProviders()` / `getAiProviderLabel()` chain |
| `server/src/services/ai.js` | `plant_disease` crop-protection prompt (bilingual contract), five-section `plantDiseaseRules` fallback, provider failover, medicine card sanitisation, `translations.hi` validation |
| `server/src/services/aiHindi.js` | `plantDiseaseRulesHi` Hindi fallback guide inside `buildHindiRules` |
| `server/src/services/artifactCache.js` | `leaf` artifact file + `fileStatus(id, kind)` |
| `server/src/app.js` | Mounts the router under `/api/plant-disease` |
| `schema.sql` | `plant_disease_scans` table + `(user_id, created_at DESC)` index |
| `web/src/pages/PlantDiseasePage.jsx` | Upload view, recent scans, result view, guide (with bundled-guide English notice), photo, delete, translated labels |
| `web/src/components/CameraCapture.jsx` | Shared camera modal (soil + plant) |
| `web/src/components/UploadPanel.jsx` | Configurable dropzone/camera panel (soil defaults kept) |
| `web/src/components/ExplanationPanel.jsx` | Optional `onRewrite`, `footnote`, `eyebrow`, `rewriteLabel`, `busyLabel`, `errorText` props; adds **Read in both languages**; delegates content and medicine cards to `ExplainContent.jsx` |
| `web/src/components/ExplainContent.jsx` | Bilingual / active-language rendering of AI crop care guide and medicine cards; legacy note notice |
| `web/src/i18n/hi/plant.js`, `web/src/i18n/hi/common.js` | Hindi plant page strings, class/condition labels, guide headings, medicine type names |
| `server/test/plantDisease.test.js` | API tests with fake sidecar and test DB |
| `server/test/plantKnowledge.test.js` | Label parsing, 76-label guide coverage, crop list |
| `tests/test_plant_disease_model.py` | Python wrapper tests |

## How to use it

- Browser: open **Plant disease** in the sidebar or **Scan a leaf** on the Overview. Choose **Take photo** (allows camera, frame one leaf and capture) or **Choose a photo** / drag a JPG, PNG or WebP (max 5 MB). After the result loads, review the crop, condition or healthy badge, confidence, top 5, photo, bundled guide and the **AI crop care guide** (harm, spread, immediate remedies, medicine and how to use it, medicine cards, before you act). Use **Regenerate guide** to retry the AI guide, **New scan** to scan another leaf, or **Delete scan** (then **Confirm delete**) to remove it. Recent scans on the upload view and **Leaf scans** on History reopen saved results.
- API:
  ```bash
  curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -F "image=@leaf.jpg" http://127.0.0.1:4000/api/plant-disease
  curl -b cookies.txt "http://127.0.0.1:4000/api/plant-disease/scans?page=1&limit=10"
  curl -b cookies.txt "http://127.0.0.1:4000/api/plant-disease/scans/<id>"
  curl -b cookies.txt -o leaf.jpg "http://127.0.0.1:4000/api/plant-disease/scans/<id>/photo"
  curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -X POST "http://127.0.0.1:4000/api/plant-disease/scans/<id>/explanation"
  curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -X DELETE "http://127.0.0.1:4000/api/plant-disease/scans/<id>"
  ```
- Camera needs a secure context: `http://localhost`, `http://127.0.0.1` and HTTPS work; a plain-HTTP LAN address shows the secure-context message and still allows upload.
- Tips for a good scan: one leaf filling most of the frame, even daylight, plain background, sharp focus. The model predicts one class per photo; it is not a multi-leaf or whole-field detector.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | `plant_disease_scans` table (created by `npm run db:setup`) |
| `ARTIFACT_TTL_MINUTES` | No | How long `leaf.jpg` stays viewable (default 30, sliding from scan creation) |
| `ARTIFACT_CLEANUP_INTERVAL_SECONDS` | No | Cache sweep interval (default 300) |
| `UPLOAD_MAX_BYTES` | No | Leaf upload limit (default 5 MB / 5,242,880 bytes) |
| `SOIL_CACHE_DIR` | No | Runtime cache root; must be readable by the sidecar |
| `ML_SERVICE_AUTOSTART`, `ML_SERVICE_URL`, `ML_INTERNAL_TOKEN` | No extra setup | Sidecar is started and authenticated by Node as before |
| `LLM_API_KEY` / `LLM_*` | No | Priority 1 OpenAI-compatible AI provider |
| `GROQ_API_KEY`, `GROQ_MODEL` (default `openai/gpt-oss-120b`) | No | Priority 2 Groq provider for the AI crop care guide and other notes |
| `GEMINI_API_KEY` (alias `Gemini_API_Key`), `GEMINI_MODEL` (default `gemini-2.5-flash`) | No | Priority 3 Gemini OpenAI-compatible provider |
| `SARVAM_API_KEY`, `SARVAM_CHAT_MODEL` | No | Priority 4 Sarvam provider; without any provider key the five-section rules guide is used |

Providers are tried in the order above and the next one takes over on timeout, HTTP error or invalid JSON. Python needs `timm` installed in the interpreter that runs `ml_service/server.py`. The bundled model, labels and guides need no new environment variable.

## Errors and edge cases

| Situation | Result |
|---|---|
| Not signed in (API) | 401 `UNAUTHENTICATED`; SPA redirects to `/login` |
| Missing CSRF header on POST/DELETE | 403 `CSRF_TOKEN_INVALID` |
| No file in `image` field | 400 `IMAGE_REQUIRED` (`fields.image`) |
| Wrong field name or multiple files | 400 `UNEXPECTED_UPLOAD` |
| File > 5 MB | 413 `PAYLOAD_TOO_LARGE` |
| Not a readable JPG/PNG/WebP | 415 `UNSUPPORTED_IMAGE` |
| Under 32 px or over 12,000 px per side / 50 MP | 400 `IMAGE_TOO_SMALL` / `IMAGE_TOO_LARGE` |
| Too many scans | 429 `RATE_LIMITED` (analysis limiter, 30 / 15 min per user) |
| Too many guide regenerations | 429 `RATE_LIMITED` (AI limiter, 20 / 15 min per user) |
| Weights, labels or `timm` missing | 503 `PLANT_MODEL_UNAVAILABLE`; cache dir removed, nothing saved |
| Sidecar down, timed out or returned bad data | 503 `ML_UNAVAILABLE`; cache dir removed, nothing saved |
| AI provider down, timed out or invalid JSON | Tries the next configured provider; if all fail, 200 with five-section bilingual rules guide and `fallbackReason` |
| AI reply is missing `translations.hi`, the Hindi block has a different section/medicine count, or a Hindi medicine item contains a numeric dose | Reply rejected like invalid JSON: corrective retry, next provider, then bilingual rules fallback |
| AI medicine card names a banned ingredient, includes a numeric dose or has an unknown type | That card is dropped during parsing; sections and remaining cards still render |
| Saved scan from before the bilingual contract (no `translations.hi`) | Guide renders in English; in Hindi/bilingual mode a notice asks to tap **Regenerate guide**; **Read in both languages** is disabled until regenerated |
| Healthy leaf with an AI guide | Guide says no medicine is needed; no medicine cards are shown |
| Another user's scan ID (detail, photo, rewrite, delete) | 404 `SCAN_NOT_FOUND` |
| Malformed scan ID | 404 `SCAN_NOT_FOUND` |
| Photo expired / cache wiped by restart | 404 `PHOTO_EXPIRED` on the photo route; page shows "photo cleared" placeholder; crop, guide and AI crop guide remain |
| Leaf healthy | `healthy: true`, condition `Healthy`, healthy badges and healthy-leaf guide |
| Low-confidence prediction | AI or rules guide mentions the moderate confidence and the runner-up match; photo tip shown on result |
| Camera blocked / unavailable / insecure context | Specific inline message in the camera modal; upload still works |
| Camera works only on HTTPS or localhost | Page shows secure-context explanation on plain-HTTP non-localhost origins |
| Unknown label from sidecar | 503 `ML_UNAVAILABLE`; cache dir removed |

## Tests

- `tests/test_plant_disease_model.py` (6 tests): 76 unique labels across 18 crops, availability check, missing image error before model load, missing weights → `PlantDiseaseModelUnavailable`, unreadable labels → unavailable, prediction shape/sorting/top-5 probability bounds on a synthetic image.
- `server/test/plantKnowledge.test.js`: label parsing, crop count and list, guide coverage for all 76 labels, healthy guide and consult line.
- `server/test/ai.test.js`: `plant_disease` prompt for the five-section bilingual AI crop care guide, active-ingredient/medicine rules, PII-free context and `translations.hi` requirements; five-section rules fallback for diseased, healthy and moderate-confidence leaves in English and Hindi; strict Hindi block validation (missing block, wrong section/medicine count, Hindi numeric dose) and legacy-compatible parsing; medicine card parsing, caps and sanitisation (banned ingredient, numeric dose, unknown type); provider request shapes (including Groq reasoning effort and Gemini OpenAI-compatible endpoint), automatic failover from Groq to Gemini, and fallback to rules when every provider fails.
- `server/test/config.test.js`: provider keys, default models and base URLs, priority order, custom models and the `Gemini_API_Key` alias.
- `server/test/plantDisease.test.js`: auth, upload validation, upload → cache `leaf.jpg` + DB row + DTO (including stored medicine cards from the fake AI), owner isolation on every route, list/pagination, rewrite (AI and fallback), expired photo `PHOTO_EXPIRED`, delete + cache cleanup, unavailable model 503 with cleanup, rate limits.
- `server/test/artifactCache.test.js`: `leaf` artifact file and `fileStatus` TTL reporting alongside the existing soil artifacts.
- `server/test/mlClient.test.js`: `/plant-disease` request body/header and 503 `PLANT_MODEL_UNAVAILABLE` mapping.

## Known limits

- The AI crop care guide is generated from one leaf photo, the bundled guide and the top-5 matches; it is a decision aid, not a laboratory diagnosis or prescription. Medicine cards name active ingredients with formulation only (no brand or trade names) and contain no numeric doses; they are filtered for banned ingredients and numeric doses, but the farmer must confirm the product is registered for that crop and follow the printed label with a local agriculture officer or Krishi Vigyan Kendra.
- If the LLM is unavailable, the rules guide still explains harm, spread, immediate remedies and safe-use basics but deliberately does not name a medicine; **Regenerate guide** retries when a provider is available again.
- The model recognises one leaf from 18 crops (76 classes); live AI verification used representative diseased and healthy leaves, not all 76 labels.
- The bundled crop guide text (`plantDiseaseKnowledge.js`) is English-only content; its headings/labels are translated and the page shows a notice in Hindi. AI-generated Hindi guide and medicine text is model output and may vary in wording between regenerations.
