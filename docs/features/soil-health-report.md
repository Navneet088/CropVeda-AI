# Feature: Soil Health PDF Report

## Purpose

Lets a signed-in farmer download an A4 PDF ("Soil Health Report") for a completed test. The PDF is produced by the existing ReportLab generator in `backend/report/report_generator.py`, called through the Python sidecar, and uses the farmer's saved profile plus the stored soil, crop, fertilizer and health results.

## How it works

1. **User action** — on the Fertilizer page, after the analysis is complete, the user clicks **Download PDF report**.
2. **Request** — the SPA calls `POST /api/analyses/:id/report` with the session cookie and `X-CSRF-Token` (no request body). It expects a binary PDF and saves it via a temporary `<a download>` element using the filename from `Content-Disposition` (`cropveda-report-<first 8 chars>.pdf`).
3. **Authorisation and gating** — `ownedRow()` requires the analysis to belong to the signed-in user (404 otherwise) and requires `fertilizer_result` to exist (409 `ANALYSIS_INCOMPLETE` otherwise). The per-user `report` rate limit applies (15 per 15 minutes).
4. **Payload assembly** (`server/src/routes/analyses.js`):
   - Loads the user's `full_name`, `farm_name`, `location`.
   - `version` = `SS-<first 8 chars of the analysis UUID>` (server-generated, no client input).
   - `created_at` = completion time formatted in IST (`Asia/Kolkata`), or now if missing.
   - `crop_n/p/k/ph` from `crop_inputs`; `organic_carbon`, `fertilizer_moisture`, `electrical_conductivity` from `fertilizer_inputs`.
   - `soil_analysis` with `soil_type`, `confidence`, `class_id` and `explanation_image` (absolute path to cached `gradcam.jpg` only if it still exists).
   - `crop_recommendation.crop` = crop display label.
   - `fertilizer_recommendation` with `fertilizer`, `confidence`, `shap_image` (cached `shap.png` path or `null`) and `top_features`.
   - `soil_health` with score, status, parameters (keys mapped to the generator's `organic_carbon` / `electrical_conductivity` naming), deficiency labels and recommendations.
5. **Sidecar** — `POST /report { data, output_path }` validates that `output_path` is inside the runtime cache, removes any previous file, calls `generate_soil_health_report(data, output_path)` writing `runtime/cache/analyses/<id>/report.pdf`, and returns `{ ok: true }`. Missing image paths are skipped silently by the generator.
6. **Response** — Node verifies the file exists and streams it with `Content-Type: application/pdf`, `Content-Length`, `Content-Disposition: attachment; filename="cropveda-report-<short>.pdf"` and `Cache-Control: private, no-store`.

PDF sections (from the legacy generator): header table (farmer, farm name, location, version, generated-on, status), soil health summary with score gauge/status and deficiencies, soil type with Grad-CAM image when present, nutrient levels table, best-suited crop, fertilizer to apply, recommendations, fertilizer model explanation with SHAP chart and top features when present.

The report PDF lives in the runtime cache alongside images, so it expires with the entry and is removed on restart or analysis delete. Generating again simply rewrites it.

## Files involved

| File | Role |
|---|---|
| `server/src/routes/analyses.js` | `POST /analyses/:id/report`: ownership, gating, payload assembly, sidecar call, streaming response |
| `server/src/services/mlClient.js` | `report()` call; maps failures to `REPORT_FAILED` |
| `server/src/services/artifactCache.js` | Cache directory and `getPath('gradcam' | 'shap' | 'report')` |
| `ml_service/server.py` | `/report` endpoint with path containment and token check |
| `backend/report/report_generator.py` | `generate_soil_health_report(data, output_path)` (legacy generator; also accepts `farm_name` for the Farm ID/farm field) |
| `web/src/pages/FertilizerPage.jsx` | Download button, blob download, success/error status |
| `web/src/lib/api.js` | Request helper used by the page (blob response handled in the page) |

## How to use it

In the UI: complete all three steps, then click **Download PDF report** on the Fertilizer page. The browser downloads `cropveda-report-xxxxxxxx.pdf`.

Via API:

```bash
curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -X POST \
  -o cropveda-report.pdf -D - \
  http://127.0.0.1:4000/api/analyses/<id>/report
```

Success returns `200`, `Content-Type: application/pdf` and an attachment header. Verified live on 2026-12-29 (download succeeded in the browser; works even after images have expired and after a server restart).

## Configuration

No report-specific variables. `ARTIFACT_TTL_MINUTES` controls how long `report.pdf` survives in the cache; the Node server must reach the sidecar (`ML_SERVICE_*`) and be able to write `runtime/cache`.

## Errors and edge cases

| Situation | Status / code | Notes |
|---|---|---|
| Not signed in | 401 `UNAUTHENTICATED` | — |
| Unknown or foreign analysis | 404 `ANALYSIS_NOT_FOUND` | Foreign IDs never reveal existence |
| Fertilizer step not completed | 409 `ANALYSIS_INCOMPLETE` | Message: "Complete all three steps before downloading the report." |
| Sidecar/generator failure or no file | 500 `REPORT_FAILED` | Generic message; details logged server-side |
| Sidecar unreachable | 500 `REPORT_FAILED` via mlClient path mapping | — |
| Images expired or server restarted | 200 | PDF generated without Grad-CAM/SHAP images |
| Rate limit | 429 `RATE_LIMITED` | 15 reports per 15 minutes per user |
| Repeated clicks | Each regenerates the same cached file and streams it | — |

`version` and the download filename are generated on the server from the UUID prefix, so there is no path-injection risk from clients.

## Tests

- `server/test/api.test.js` — "PDF report is generated only for complete tests and reflects the farmer profile": verifies 409 before completion, 200 PDF afterwards, that the payload passed to the sidecar carries the farmer's profile fields (`farmer_name`, `farm_name`, `location`), server-generated version, and that an unauthenticated request is rejected.
- `npm run test:py` — `tests/test_report_generator.py` covers the ReportLab generator (sections, helpers, missing values).

Not covered automatically: visual layout of the PDF, real embedded images (verified live in earlier legacy E2E and via the sidecar in v2 smoke runs).

## Known limits and next steps

- No history/trend table is passed by the v2 route (the legacy generator supports it if a `history` list is added).
- PDF is generated synchronously in the request.
- Old analyses regenerated after a restart have text but no Grad-CAM/SHAP images.
- The report is not stored permanently; downloading again re-creates it from stored JSONB results plus currently cached images.
