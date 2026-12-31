# Feature: Analysis History

## Purpose

Gives each signed-in user a private list of their own soil tests, newest first. A farmer can reopen any test's soil, crop and fertilizer pages, check the status of a draft test, delete a test they no longer need, and still read saved results after the runtime images have expired.

## How it works

1. **Page** — `GET /history` serves the React SPA; `HistoryPage.jsx` calls `GET /api/analyses?page=<n>&limit=<n>` with the session cookie. Page size is 10 by default on the API; the page renders the returned summaries with pagination controls (Previous / Next and "Showing x–y of total").
2. **Backend list query** — `server/src/routes/analyses.js` validates `page` (≥ 1) and `limit` (1–50), then runs two queries in parallel:
   ```sql
   SELECT a.id, a.status, a.created_at, a.completed_at, a.health_score, a.health_status,
          a.soil_result->>'soilType' AS soil_type,
          (a.soil_result->>'confidence')::float8 AS soil_confidence,
          a.crop_result->>'recommendedCrop' AS recommended_crop,
          a.crop_result->>'recommendedCropLabel' AS recommended_crop_label,
          (a.crop_result->>'confidence')::float8 AS recommended_crop_confidence,
          a.fertilizer_result->>'fertilizer' AS recommended_fertilizer,
          (a.fertilizer_result->>'confidence')::float8 AS recommended_fertilizer_confidence,
          (a.crop_result IS NOT NULL) AS has_crop,
          (a.fertilizer_result IS NOT NULL) AS has_fertilizer
   FROM analyses a
   WHERE a.user_id = $1
   ORDER BY a.created_at DESC, a.id DESC
   LIMIT $2 OFFSET $3
   ```
   plus `SELECT COUNT(*)::int AS total FROM analyses WHERE user_id = $1`. Response: `{ items, page, limit, total, totalPages }` (`totalPages` is 0 when empty), `Cache-Control: no-store`.
3. **Summary fields** — `analysisSummaryDto` maps each row to `{ id, status, soilType, soilConfidence, recommendedCrop, recommendedCropLabel, recommendedCropConfidence, recommendedFertilizer, recommendedFertilizerConfidence, healthScore, healthStatus, hasCrop, hasFertilizer, createdAt, completedAt }`. Summaries never include inputs or explanations, keeping the list light.
4. **Rendering** — each card shows the soil type (or "Soil test"), a `Complete` or `Draft` badge, creation date and time (`formatDateTime`), soil confidence, crop, fertilizer, health score/status badge when available, and actions:
   - **Open** — links to `/soil?a=<id>`, `/crop?a=<id>`, `/fertilizer?a=<id>` depending on which steps exist.
   - **Delete** — a two-step inline confirmation (`ConfirmAction`: click Delete → Confirm delete / Cancel) calls `DELETE /api/analyses/:id`; on success the list reloads (and the Overview updates on its next load). Cancel leaves the row untouched.
5. **Overview integration** — `OverviewPage.jsx` uses `GET /api/analyses/active` and a recent list (`GET /api/analyses?page=1&limit=4`). `/crop` and `/fertilizer` without `?a=` also fall back to the active analysis (`useActiveAnalysis`), so a returning farmer lands on the latest test without re-entering anything.
6. **After expiry** — analysis rows keep all numeric results, explanations and health data in JSONB, so history and reopened pages always work. Only photos, Grad-CAM and SHAP charts (runtime cache) disappear; the pages show "no longer available" placeholders. PDF reports and voice summaries can still be generated.

## Files involved

| File | Role |
|---|---|
| `web/src/pages/HistoryPage.jsx` | Paginated list, states, delete confirmation, reopen links |
| `web/src/pages/OverviewPage.jsx` | Active test summary, recent analyses, greeting |
| `web/src/components/ConfirmAction.jsx` | Accessible two-step confirm/cancel control |
| `web/src/hooks/useActiveAnalysis.js` | `?a=<id>` or `/analyses/active` fallback |
| `web/src/pages/SoilPage.jsx`, `CropPage.jsx`, `FertilizerPage.jsx` | Reopen specific analysis via `?a=<id>` |
| `server/src/routes/analyses.js` | List, active, detail, delete endpoints |
| `server/src/services/analysisMapper.js` | `analysisSummaryDto`, `analysisDto`, artifact status |
| `schema.sql` | `analyses` table and `idx_analyses_user_created` index |

## How to use it

- Browser: open **History** in the sidebar (`/history`). Use the page buttons to move between pages; click **Open** to reopen a test; **Delete** then **Confirm delete** to remove it.
- API:
  ```bash
  curl -b cookies.txt "http://127.0.0.1:4000/api/analyses?page=1&limit=10"
  curl -b cookies.txt "http://127.0.0.1:4000/api/analyses/active"
  curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -X DELETE "http://127.0.0.1:4000/api/analyses/<id>"
  ```
- Verified in the live browser E2E on 2026-12-29: two analyses listed with distinct soil types/statuses, Cancel left the row intact, logout/login returned to the last page with the session and list intact, and after a server restart the reopened analysis still showed soil/crop/fertilizer results with expired-image placeholders.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | History needs the PostgreSQL `analyses` table (created by `npm run db:setup`) |
| `ARTIFACT_TTL_MINUTES` | No | How long photos/Grad-CAM/SHAP for any listed analysis remain viewable (default 30) |

## Errors and edge cases

| Situation | Result |
|---|---|
| Not signed in | 401 `UNAUTHENTICATED`; SPA redirects to `/login` |
| Invalid `page` / `limit` | 400 `VALIDATION_ERROR` with `fields` |
| No analyses yet | 200 `{ items: [], total: 0, totalPages: 0 }`; page shows an empty state linking to `/soil` |
| Another user's analysis ID | 404 `ANALYSIS_NOT_FOUND` on detail, delete, artifacts, report, voice |
| Delete already deleted/foreign | 404 `ANALYSIS_NOT_FOUND` |
| Database unreachable | 500 `INTERNAL_ERROR` (logged server-side); page shows a retry/error state |
| Many analyses | Server-side pagination (`limit` ≤ 50) backed by `idx_analyses_user_created` |
| Images expired or server restarted | Results and history remain; Grad-CAM/SHAP placeholders; report and voice still work |
| Re-running crop on an old test | Fertilizer stage is cleared, test becomes `Draft`, health columns and stale SHAP/report removed |

## Tests

- `server/test/api.test.js` — "history and active test queries return the right summaries" (pagination, active preference for drafts, own-data scoping), "deleting a test removes its record, cache directory and history entry" (delete + cache cleanup + disappears from list), "re-running the crop step resets the fertilizer stage and clears stale artifacts", and artifact/report tests that rely on ownership.
- History is covered only by the Node suite (`server/test/api.test.js`); the Python suite covers model, report and voice helpers.

Not automated: React page rendering and the confirm-delete interaction (checked manually in browser E2E screenshots on desktop and 390 px mobile; no overflow at 390 px).

## Known limits and next steps

- No server-side search or filters yet; the list is ordered only by newest first.
- Deleting a user account is not exposed in the UI (analyses cascade on user deletion at the database level).
- Runtime images for analyses not viewed recently are gone by design; there is no "regenerate heatmap" action on old analyses.
- Timestamps are rendered in the browser's local timezone; the PDF uses IST.
