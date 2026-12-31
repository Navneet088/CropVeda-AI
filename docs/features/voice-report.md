# Feature: Voice Summary (Sarvam AI)

## Purpose

Reads a completed analysis aloud in an Indian language. The Node server composes a short English summary from the stored results (clients cannot send arbitrary text), the Python sidecar translates it (unless English) and synthesises speech with Sarvam AI, and the browser plays the returned WAV audio.

## How it works

1. **User action** — on the completed Fertilizer page, the user picks a language (defaults to the profile's `preferredLanguage`, saved in Settings) and clicks **Play voice summary** / **Generate voice summary**.
2. **Request** — `POST /api/analyses/:id/voice` with `{ "language": "<code>" }` (optional; strict body). Requester must own the analysis and the analysis must be complete (`fertilizer_result` present).
3. **Summary composition** (`buildVoiceSummary` in `server/src/routes/analyses.js`) — builds text from the stored row only:
   - "CropVeda AI field summary."
   - soil type and confidence percentage (if soil result exists),
   - top crop display label (if crop result exists),
   - recommended fertilizer and confidence percentage (if fertilizer result exists),
   - health score `/ 100`, status, list of parameter labels needing attention or "No major deficiencies were flagged.",
   - "This is a decision aid. Confirm major input decisions with a local agriculture officer."
4. **Language** — body `language`, else the user's `preferred_language`, else `en-IN`. Zod restricts it to the 11 supported codes.
5. **Sidecar** — `POST /voice { text, language }` (timeout capped at 60 s). `ml_service/server.py` checks `SARVAM_API_KEY` (503 `VOICE_UNAVAILABLE` when absent), calls the legacy `backend/sarvam_voice.py` helpers `translate_report(text, language)` (skipped for `en-IN`) and `generate_voice(translated, language)` (`bulbul:v3`, speaker `shubh`), validates the base64 audio and returns `{ audio, translatedText, language }`. Translation/TTS errors become 502 `VOICE_FAILED`; the sidecar logs a warning without sensitive data.
6. **Node response** — `{ audio, mimeType: "audio/wav", language, translatedText }` with `Cache-Control: no-store`. Failures map to 503 `VOICE_UNAVAILABLE` or 502 `VOICE_FAILED`.
7. **Playback** — the page sets the `<audio>` element's `src` to `data:audio/wav;base64,<audio>` and plays it; the transcript (`translatedText`) is shown under the controls. Because playback uses a `data:` URI, the app's Content-Security-Policy includes `media-src 'self' data: blob:`; without it the browser blocks the audio with `MEDIA_ELEMENT_ERROR: Media load rejected by URL safety check`.

## Supported languages

`en-IN` (English), `hi-IN` (Hindi), `bn-IN` (Bengali), `ta-IN` (Tamil), `te-IN` (Telugu), `kn-IN` (Kannada), `ml-IN` (Malayalam), `mr-IN` (Marathi), `gu-IN` (Gujarati), `pa-IN` (Punjabi), `od-IN` (Odia).

The list lives in `server/src/config.js` (`SUPPORTED_LANGUAGES`), is returned by `/api/meta` (`voiceLanguages`) and used in the Settings language selector, the Fertilizer page selector and Zod validation. The sidecar receives its list from the legacy `backend/sarvam_voice.py`.

## Files involved

| File | Role |
|---|---|
| `server/src/routes/analyses.js` | `buildVoiceSummary`, `POST /analyses/:id/voice`, language defaulting |
| `server/src/config.js` | `SUPPORTED_LANGUAGES` |
| `server/src/validation.js` | `voiceSchema` |
| `server/src/services/mlClient.js` | `/voice` call with 60 s timeout and 502/503 mapping |
| `ml_service/server.py` | `/voice` endpoint: token, length/language checks, Sarvam key check, legacy helper calls |
| `backend/sarvam_voice.py` | Legacy `translate_report`, `generate_voice`, `SUPPORTED_LANGUAGES` |
| `web/src/pages/FertilizerPage.jsx` | Language select, generate button, `<audio controls autoPlay>`, transcript, error/success status |
| `web/src/pages/SettingsPage.jsx` | `preferredLanguage` profile field |
| `web/src/lib/constants.js` | `SUPPORTED_LANGUAGES` with display names |
| `server/src/app.js` | CSP `mediaSrc: ["'self'", 'data:', 'blob:']` |

## How to use it

In the UI: finish the fertilizer step, choose a language if needed, click **Play voice summary**.

Via API:

```bash
curl -b cookies.txt -H "X-CSRF-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"language":"hi-IN"}' \
  http://127.0.0.1:4000/api/analyses/<id>/voice
```

Response (truncated):

```json
{
  "audio": "<long base64 WAV>",
  "mimeType": "audio/wav",
  "language": "hi-IN",
  "translatedText": "<Hindi translation>"
}
```

Verified live on 2026-12-29 with the configured Sarvam key: a Hindi (`hi-IN`) summary returned a WAV `data:` URI, the `<audio>` element reported a 27 s duration, `currentTime` advanced and no media error occurred after the CSP `media-src` fix. Voice generation also succeeded after a server restart when cached images had expired.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | For voice only | Sarvam subscription key read by the sidecar; without it `/voice` returns 503 `VOICE_UNAVAILABLE` |
| `ML_SERVICE_*`, `ML_INTERNAL_TOKEN` | Yes | Sidecar transport |

The voice summary is independent of `LLM_API_KEY`/`SARVAM_CHAT_MODEL` explanations; both use the same Sarvam subscription when `SARVAM_API_KEY` is set.

## Errors and edge cases

| Situation | Status / code | Notes |
|---|---|---|
| Not signed in | 401 `UNAUTHENTICATED` | — |
| Foreign or unknown analysis | 404 `ANALYSIS_NOT_FOUND` | — |
| Fertilizer step not completed | 409 `ANALYSIS_INCOMPLETE` | — |
| Unsupported language code | 400 `VALIDATION_ERROR` | Zod enum check |
| `SARVAM_API_KEY` missing | 503 `VOICE_UNAVAILABLE` | Message: "Voice summaries are not configured on this server." |
| Sarvam translate/TTS error or invalid base64 | 502 `VOICE_FAILED` | Message: "The voice service could not generate audio right now. Please try again later." |
| Rate limit | 429 `RATE_LIMITED` | 15 per 15 minutes per user |
| Browser blocks autoplay | — | Audio element remains with controls; user can press play |
| CSP blocks `data:` audio | — | Fixed by `media-src 'self' data: blob:`; regression-tested in `server/test/api.test.js` |

## Tests

- `server/test/api.test.js` — "voice summary returns audio and respects language choice": verifies the sidecar receives server-composed text (not client text), the chosen language, the response shape, profile default language, prerequisite conflict and auth. The CSP assertions in "health, meta and API 404" check `media-src 'self' data: blob:` and that `script-src` has no `unsafe-inline`/`unsafe-eval`.
- `npm run test:py` — `tests/test_voice_service.py` covers the voice service with mocked Sarvam (the legacy Flask voice route was removed with the old app).

Not automated: real Sarvam audio quality, browser playback and autoplay policy (verified manually in the browser and via the headless CSP check).

## Known limits and next steps

- External paid API; every click calls translation (unless English) and TTS. No audio caching; rate limiting is per user.
- The summary text is fixed English template; there is no free-form text input by design.
- Audio MIME type is assumed `audio/wav`.
- Voice depends on the sidecar being up; unlike explanations there is no offline fallback.
