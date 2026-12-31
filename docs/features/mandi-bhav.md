# Feature: Mandi Bhav

## Purpose

Mandi Bhav gives a signed-in farmer or field adviser one place to check the latest available wholesale (mandi) rates for major Indian anaaj: 8 cereals & millets, 5 pulses and 5 oilseeds (18 items). Every item has a locally hosted photo, English and Hindi/local names, the modal rate per quintal with min–max range, rate date, and — when the upstream quota allows — arrival quantity in tonnes. Users can filter All India (default) or one of the 36 states/UTs, search or filter by category, and add priced items to an estimate-only **Sale basket** (quintals × modal rate) to plan what their produce could fetch.

Prices come from the **CEDA Agmarknet API** with a key supplied by the user in the server `.env`. CEDA allows only **40 requests per hour per key** and its feed lags the calendar date, so the feature is built around a shared PostgreSQL cache, a quota-aware single-flight refresh and honest "latest available rates" wording — it never labels old rows as today's rates.

The feature is an information and planning aid only. There is no order, checkout, payment, trader contact or price forecast.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `CEDA_API_KEY` | For Mandi Bhav | CEDA Agmarknet API key. Sent as `Authorization: Bearer <key>` from the Node server only; never returned to clients, logged or bundled. When empty the service starts in unconfigured mode: `mandiEnabled` is `false`, the nav/Overview card is hidden, `GET /api/mandi/overview` returns `{ configured: false, items: [] }` and `/mandi` shows the setup card |
| `CEDA_BASE_URL` | No | Upstream base URL (default `https://api.ceda.ashoka.edu.in/v1/agmarknet`) |
| `CEDA_TIMEOUT_MS` | No | Per-request timeout in ms, 2000–150000, default `90000` |
| `MANDI_CACHE_TTL_MINUTES` | No | Price and quantity cache TTL in minutes, 5–10080, default `360` (6 hours) |
| `MANDI_CACHE_NAMESPACE` | No | Prefix for `mandi_price_cache` keys (default `v1`). Tests use a scratch namespace so they never touch live rows |

```env
CEDA_API_KEY=<your CEDA key>
# CEDA_BASE_URL=https://api.ceda.ashoka.edu.in/v1/agmarknet
# CEDA_TIMEOUT_MS=90000
# MANDI_CACHE_TTL_MINUTES=360
```

Apply the schema table with `npm run db:setup` (idempotent; creates `mandi_price_cache`) and restart the server. Startup logs report `mandiConfigured: true|false`.

## Catalog and photos

`server/src/services/mandiCatalog.js` is the single source of truth for categories, states/UTs and items. `web/src/lib/mandi.js` mirrors the state/category lists and item ids for the browser.

| Category | Items (id → English name / local name) |
|---|---|
| Cereals & millets (`cereals`, 8) | `wheat` Wheat / Gehun · `paddy` Paddy (Dhan) / Dhan · `rice` Rice / Chawal · `maize` Maize / Makka · `jowar` Jowar / Sorghum · `bajra` Bajra / Pearl millet · `ragi` Ragi / Finger millet · `barley` Barley / Jau |
| Pulses (`pulses`, 5) | `chana` Bengal Gram / Chana · `tur` Arhar (Tur) / Tur · `urad` Black Gram / Urad · `moong` Green Gram / Moong · `masur` Lentil / Masoor |
| Oilseeds (`oilseeds`, 5) | `groundnut` Groundnut / Moongfali · `mustard` Mustard / Sarson · `soybean` Soybean / Soyabean · `til` Sesamum / Til · `sunflower` Sunflower / Surajmukhi |

- **States:** `0` = All India (default), `1–36` = states/UTs in the CEDA `census_state_id` ordering (e.g. 3 Punjab, 9 Uttar Pradesh, 10 Bihar, 23 Madhya Pradesh, 24 Gujarat, 27 Maharashtra, 29 Karnataka, 33 Tamil Nadu, 36 Telangana). The server validates the id; the client lists the same 37 options.
- **Images:** 18 self-hosted WebP photos (640×480, ~934 KB total) at `web/public/grains/<id>.webp`, served as static `/grains/*`. They are cropped/compressed Wikimedia Commons files under CC BY / CC BY-SA / public domain / CC0; credits live in `web/public/grains/CREDITS.md`, on the page ("Photo credits & data source") and in each item's `credit` object. Because photos are local, CSP stays `img-src 'self' data: blob:` and no remote image requests are made.

## How it works

### Verified CEDA API contract

- Base: `https://api.ceda.ashoka.edu.in/v1/agmarknet`; header `Authorization: Bearer <CEDA_API_KEY>`.
- `POST /prices` and `POST /quantities` with JSON body `{ commodity_id, state_id, from_date, to_date }` (`YYYY-MM-DD`; `state_id: 0` = All India, `1–36` = states/UTs).
- Response envelope `{ output: { type, message, data: [...] } }`; an empty range returns HTTP 200 with `output.message: "No data exists"` and empty `data`. The parser tolerates small envelope/field variants.
- Quota headers: `ratelimit-limit`, `ratelimit-remaining`, `ratelimit-reset` (seconds until reset; epoch seconds also accepted). Live quota observed: 40/hour.
- Latency scales with date range (live probes: 7 days ~7–20 s, 30 days ~25 s, 90 days ~56 s).
- Live feed lag: on 2026-12-30 the newest rows across All India wheat were dated **2025-10-30** (426 days before the check date). The catalog is therefore designed around an adaptive window ending at the feed's newest available date, not "today".

### Request flow (`GET /api/mandi/overview?state=`)

1. `requireAuth` + per-user mandi limiter (60 / 15 min). `Cache-Control: no-store`.
2. Unconfigured → `{ configured: false, items: [] }`.
3. Strict Zod validation of `state` (integer 0–36, default 0; unknown query keys rejected → 400 `VALIDATION_ERROR`).
4. Service loads the persisted quota snapshot once (`quota:<ns>`), reads the state's cache rows from PostgreSQL (prices, quantities, stage 1 anchor/empty marker) merged with an in-memory mirror, and checks whether any item lacks a fresh price row.
5. If work is needed and the state is not in the 60 s incomplete-refresh cooldown, one background refresh starts (or joins an in-flight one). The request waits at most 1.5 s (`PROGRESS_WAIT_MS`); slower CEDA refreshes keep running in the background and the page polls about every 3 s while `refreshing` is true. Each fetched item is persisted immediately, so progress shows up card by card and survives an interrupted refresh or restart.
6. The overview DTO is built from whatever is cached: items with `status: "ok"` (+ `price`, optional `arrival`), `empty` (feed had no trade rows) or `unavailable` (not cached / failed). `dataAsOf` is the newest price date across available items; `fetchedAt` is the newest cache write for the state.
7. If nothing at all is cached and no refresh is running: key rejection → 503 `MANDI_KEY_INVALID`; quota spent → 503 `MANDI_BUSY` with retry minutes; otherwise 503 `MANDI_UNAVAILABLE`. These curated 503s use `AppError` with `expose: true` so their safe message reaches the user; raw 5xx errors stay generic.

### Refresh algorithm and quota budget

All budget constants live at the top of `server/src/services/mandi.js`:

| Constant / rule | Value | Why |
|---|---|---|
| Feed anchor | `anchor:<ns>` | Newest date the CEDA feed has price rows. Discovered once from **All India (state 0) wheat** by probing 365-day windows newest-to-oldest (up to 6 steps), shared by every state, with a shared in-flight promise. 30-minute grace window; an all-empty probe is remembered for 30 minutes. One global anchor avoids a single sparse state pinning a stale cutoff for everyone |
| Price window | `ITEM_WINDOW_DAYS = 30` | Each missing/stale item requests a 30-day window ending at the anchor date (far faster than 90+ days on CEDA) |
| Price concurrency | `ITEM_CONCURRENCY = 6` | Bounded parallel queries; live probes handled 4–6 concurrent CEDA calls well |
| Quantity window / concurrency | `QUANTITY_WINDOW_DAYS = 7`, `QUANTITY_CONCURRENCY = 6` | Arrival quantities are fetched in a 7-day window ending at the item's latest price date (aggregated tonnes per latest date) |
| Quantity reserve | `QUANTITY_RESERVE = 20` | Arrival calls only run when remaining quota exceeds 20, keeping enough calls for a full state price refresh; quantities are refreshed only when price is fresh and the quantity row is missing, stale or for an older `forDate` |
| Quota limit / guard | `DEFAULT_QUOTA_LIMIT = 40`; `remaining - inFlightCalls > 0` | Stops calling upstream the moment the quota is spent; `remaining` only decreases within a quota window (out-of-order headers safe) and resets when the `resetAt` window rolls over |
| State empty marker | `empty:<ns>:<state>` | If the probe/first fetch finds no trade rows for a state, all catalog items get calm `empty` cards for that TTL instead of burning 18 queries |
| Request wait | `PROGRESS_WAIT_MS = 1500` | Keeps the API responsive; the long tail completes in the background |
| Retry cooldown | `REFRESH_RETRY_COOLDOWN_MS = 60 s` | After an incomplete refresh (key/429/quota/upstream failure/consecutive failures) the state is not hammered on every poll |
| Consecutive failures | `MAX_CONSECUTIVE_FAILURES = 2` | Stops an item-fetch batch early when the upstream is clearly failing |
| Cache TTL | `MANDI_CACHE_TTL_MINUTES` default 360 | Fresh rows are not refetched; stale rows are still served with a notice and trigger one refresh attempt |

**Quota persistence.** After every upstream response the service reads the rate-limit headers and persists `{ remaining, limit, resetAt, observedAt }` to `quota:<ns>` (expiry = reset + 60 s, or 24 h if no reset is known). HTTP 429 marks `remaining = 0` and sets `resetAt` from the header (or now + 5 min if absent). So a server restart does not forget a spent quota. When `resetAt` passes, the in-memory quota returns to the full limit.

**Upstream errors.** 401/403 → `key_invalid`; 429 → `rate_limited`; other non-OK status, timeout (AbortSignal), network error or unexpected envelope → `unavailable`. Raw upstream bodies are never forwarded or logged as responses; logs contain only event names, state/item ids, error kinds and short error messages.

### Stale and partial behaviour

Cached data always wins over an error page:

- **Partial while refreshing** — `refreshing: true`, `partial: true`, notice "Fetching fresh rates from CEDA Agmarknet. Cards that have not arrived yet will fill in shortly." The UI keeps polling and fills cards as rows arrive.
- **Quota spent with some cached rows** — `stale`/`partial` as appropriate; notice explains that CEDA's hourly quota is used up, shows saved prices and gives the retry wait in minutes.
- **Key rejected with cached rows** — notice explains saved prices are shown and live refresh stops until `CEDA_API_KEY` is corrected.
- **Feed unreachable with cached rows** — notice explains saved rates remain available.
- **No cached rows for a state** — 503 `MANDI_BUSY` / `MANDI_KEY_INVALID` / `MANDI_UNAVAILABLE` with a safe message; the page shows an error card with Try again and keeps any other state's data intact when switching back.

### Overview DTO

`{ configured, state: { id, name }, source: { name, priceNote }, dataAsOf, fetchedAt, stale, partial, refreshing, notice, categories, items[] }`. Each item includes `id`, `commodityId`, `name`, `localName`, `category`, `image`, `imageAlt`, `credit`, `status` (`ok | empty | unavailable`), `stale`, `price` (`{ modal, min, max, date }` or `null`, ₹ per quintal), `arrival` (`{ tonnes, date }` or `null`). Full field table and error codes are in [docs/API.md](../API.md#get-apimandioverview).

## Sale basket (e-commerce-style cart)

The basket is a browser-only price estimator, not a marketplace:

- **Add** — any priced card shows a stepper: "Add to basket" adds 1 quintal; then minus/plus buttons and a typed quantity field (integers 1–10,000; out-of-range/zero typed values revert, `10001` clamps to `10000`). Removing the last quintal (minus at 1 or remove button) drops the line.
- **Persistence** — `localStorage` key `cropveda.mandiBasket.v1` stores only `{ [itemId]: quintals }` (e.g. `{"wheat":3}`). Invalid ids/quantities are discarded on load; prices are never stored or accepted from the client. The basket survives reloads and is shared across state filters (an item with no price in the selected state shows a dash and is excluded from the estimated value).
- **Totals** — line value = server modal rate × quintals; total quintals and estimated value sum all priced lines, formatted with `en-IN` grouping and ₹ (up to 2 decimals).
- **Desktop (>1220 px)** — sticky side receipt (`Basket estimate`) with item photo, name, local name, modal rate, stepper, quantity input, line value, remove button, total quintals, estimated value, "Estimate only: modal rate × your quintals. No order is placed and no payment is taken." disclaimer and Clear basket. The basket column stretches to the grid height so the sticky panel stays in view while scrolling the board.
- **Mobile / narrow (≤1220 px)** — a fixed bottom bar appears only when the basket has items, showing count, estimated value and "View basket". It opens a bottom-sheet modal (`role="dialog"`, `aria-modal="true"`, `aria-label="Sale basket"`): body scroll locked, focus moved into the sheet, Tab cycles inside it, Escape or close/scrim returns focus to the bar button and closes, scrim click works, and Clear basket hides the bar and restores scroll.
- **Accessibility** — steppers are labelled groups, quantity inputs have descriptive labels, live announcements confirm adds and removals, and the estimate disclaimer is always visible inside the basket.

## Mandi Bhav page (`/mandi`)

- **Entry points:** sidebar nav item **Mandi Bhav** and an Overview `mandi-peek` card with a strip of four grain photos and an "Open Mandi Bhav" link. Both appear only when `mandiEnabled` is true; direct visits to `/mandi` when unconfigured show the setup card ("Mandi Bhav is not connected yet" with `CEDA_API_KEY` server-side instructions) while the rest of the app works normally.
- **Header:** eyebrow "Mandi Bhav · Anaaj price board", title "Mandi Bhav", lede explaining latest available Agmarknet modal rates and the estimate basket.
- **State selector:** All India default plus 36 states/UTs; changing state fetches that state's overview. Selection is not persisted.
- **Snapshot banner:** "Latest available rates: 30 Oct 2025 · All India" with honest age wording ("Feed snapshot from CEDA Agmarknet, 426 days before today. Newer daily rates are not in the feed yet, so these are the latest available. Modal rate per quintal (100 kg).") or, when the data is current, "Modal (most common) mandi rate per quintal (100 kg) from CEDA Agmarknet." A lag styling marks old snapshots.
- **Notice strip:** server notice (`role="status"`) plus a **Refresh** button that reloads the overview — never a quota bypass. While refreshing, the button is disabled and the page polls every 3 s.
- **Filters:** category tabs (`All anaaj`, `Cereals & millets`, `Pulses`, `Oilseeds`, with counts, `aria-pressed`), debounced search across English and local names, clear-search button, and an empty state ("No anaaj matches that filter" + Clear filters).
- **Cards (3-column grid on desktop, single column on mobile):** grain photo (640×480, descriptive alt, lazy loaded), category tag, English name + local name, status pill, modal rate large with "per quintal", min–max range, rate date, arrival tonnes when available, stale/empty/unavailable messaging, and the basket stepper or "Add to basket" button. Unpriced cards stay calm (no fake numbers, no broken layout).
- **Loading state:** skeleton cards with a polite `role="status"` "Fetching latest mandi rates…" message; a new state request keeps the previous board dimmed/busy only while appropriate and clears on error.
- **Error state:** styled alert with the server's curated safe message (e.g. quota wait minutes or key problem), a Try again button, and a note that prices are cached on the server and shared across users. No key or raw upstream detail is ever shown.
- **Footer:** `<details>` "Photo credits & data source" listing each item's photo author/license/source link plus the CEDA Agmarknet data note and estimate-only disclaimer.
- **Announcements:** a visually hidden `aria-live="polite"` status region confirms basket changes.

## Files involved

| Path | Role |
|---|---|
| `server/src/services/mandiCatalog.js` | Frozen categories, 37 states/UTs, 18-item catalog with commodity ids, photos, alt text and credits |
| `server/src/services/mandi.js` | CEDA client, normalisers/summarisers, quota tracking/persistence, anchor discovery, single-flight per-state refresh, quantity reserve, overview DTO, notice logic, `toMandiAppError` |
| `server/src/routes/mandi.js` | `GET /api/mandi/overview`, auth + limiter, validation, no-store, safe error mapping |
| `server/src/validation.js` | `mandiOverviewQuerySchema` (strict `state` 0–36, default 0) |
| `server/src/errors.js` | `AppError` optional `expose` override so curated Mandi 503 messages reach users |
| `server/src/config.js`, `.env.example` | CEDA/Mandi env parsing and documentation |
| `server/src/app.js`, `server/src/index.js`, `server/src/routes/auth.js` | Router mounting, `mandiEnabled` in `/api/meta` and session config, boot DB check, startup log |
| `schema.sql`, `server/scripts/setupDb.js` | `mandi_price_cache` table + index; setup/boot verification |
| `web/src/pages/MandiPage.jsx` | Price board, snapshot/notices, filters, cards, polling, sticky basket, mobile bar + bottom sheet, setup gate/error/loading states |
| `web/src/lib/mandi.js` | State/category mirror, item ids, basket sanitise/load/save, ₹/quintal/tonne/date formatters, data-age/clamp helpers |
| `web/src/styles/mandi.css` | Page layout, snapshot/notice styles, card grid, basket receipt, bottom bar, sheet, skeletons, responsive rules |
| `web/src/App.jsx`, `web/src/components/AppShell.jsx`, `web/src/pages/OverviewPage.jsx` | `/mandi` route, nav item, Overview `mandi-peek` entry card |
| `web/public/grains/*.webp`, `CREDITS.md` | 18 local grain photos and attribution |
| `server/test/mandi.test.js` | 24 tests across 5 suites: helpers, service/cache/refresh/quota/stale behaviour, unconfigured + configured routes, route guards |

## How to use it

1. Put `CEDA_API_KEY` in `.env` (server-side only) and run `npm run db:setup` once if you have not applied the new table.
2. Restart the server and confirm the "CropVeda AI server listening" log line says `mandiConfigured: true` and `GET /api/health` is ok.
3. Sign in and open **Mandi Bhav** from the sidebar or the Overview card.
4. Pick a state (All India by default). The first load of an uncached state shows skeletons/partial cards while CEDA answers in the background; the page fills in automatically.
5. Read the snapshot banner before trusting rates: it names the data-as-of date and how many days before today it is.
6. Filter/search by category or name, then add planned quantities to the basket. Treat the basket total as an estimate at the shown modal rates, not an offer or sale.
7. To refresh a stale board, click **Refresh**; if the quota is spent, the notice tells you how many minutes to wait.

## Errors and edge cases

| Situation | API behaviour | UI behaviour |
|---|---|---|
| No `CEDA_API_KEY` | 200 `{ configured: false, items: [] }` | Setup card with server-side instructions; nav/card hidden |
| Invalid `state` or unknown query key | 400 `VALIDATION_ERROR` with `fields` | Inline error card (client only sends valid ids) |
| Not signed in | 401 `UNAUTHENTICATED` | Redirect to `/login` |
| Mandi limiter exceeded | 429 `RATE_LIMITED` | Calm error card with Retry-After-aware retry copy |
| No cache for state, quota spent | 503 `MANDI_BUSY` with retry minutes | Error card showing the curated message and Try again |
| No cache for state, key rejected | 503 `MANDI_KEY_INVALID` (names `CEDA_API_KEY`, never the key) | Error card with safe message |
| No cache for state, feed down/timeout | 503 `MANDI_UNAVAILABLE` | Error card with "Please try again shortly" + Try again |
| Some cached rows, quota spent | 200, `stale`/`partial`, quota notice | Board + notice with wait and Refresh |
| Some cached rows, key rejected | 200, `stale`, key notice | Board + notice; cached prices still usable |
| Some cached rows, upstream outage | 200, `stale`, outage notice | Board + notice |
| Item has no trade rows | Item `status: "empty"` | Calm "No trade rate for this item in <state>" card, not counted in partial failures |
| Item refresh failing repeatedly | Item stays cached/unavailable; refresh stops after 2 consecutive failures, 60 s cooldown | Partial notice; existing cards keep their data |
| Arrival quantity not fetched | `arrival: null` | Arrival line omitted, card otherwise complete |
| Basket has item with no price in current state | Not priced in current response | Line shows a dash and is excluded from estimated value; still listed with stepper/remove |
| Corrupt/old `localStorage` basket | Ignored/sanitised client-side | Empty or validated basket; no crash |
| DB read/write hiccup during cache use | Logged at warn; in-memory mirror serves current rows | Board keeps working with fetched data |

## Tests

`server/test/mandi.test.js` — 24 tests in 5 suites (all with a scratch cache namespace and fake CEDA fetch, so they never spend live quota or touch live `v1` rows):

- **Helpers (4):** CEDA envelope extraction variants; price normalisation/aggregation and summarising; quantity normalisation/summarising; safe error mapping without leaking details (curated messages marked `expose: true`).
- **Service/cache (14):** configuration and state-id validation; anchor probe from All India then item fetch for the requested state; arrival quantities filled after the hourly window resets; 20-call quantity reserve; single-flight concurrent loads sharing one refresh with progressive persistence; failing item keeps a calm partial board and retries after cooldown; per-item emptiness; state with no trade rows gets empty cards and is not re-queried; empty anchor probe remembered; key rejection/outages/unexpected payload map to 503 when nothing is cached; stale cache served on key rejection/outage/500; stale cache on 429 then quota short-circuit until reset; `MANDI_BUSY` with retry minutes when quota spent and nothing cached, recovering after reset; cached rows survive a new process and a PostgreSQL outage via the memory mirror.
- **Unconfigured routes (1):** hides Mandi Bhav (`mandiEnabled: false`), requires sign-in, returns `{ configured: false, items: [] }`.
- **Configured routes (3):** advertises Mandi Bhav and requires sign-in; default All India overview; chosen state + strict query validation.
- **Route guards (2):** per-user rate limit with standard error shape; service failures mapped to safe 503 responses (exposed curated messages).

Run with `node --test server/test/mandi.test.js` or `npm test`.

## Verification (2026-12-30)

- **Live CEDA API (server-side probes):** schema verified against the published OpenAPI docs; All India wheat anchor found as `2025-10-30`; live refresh populated 13 priced items in `price:v1:0:*` (e.g. wheat modal ₹2,525.59, paddy ₹2,260.80, rice ₹3,566.04, maize ₹1,898.35) and exhausted the 40-call hourly quota (`quota:v1`: limit 40, remaining 0, resetAt `2026-12-30T16:00:09.916Z`). The quota snapshot is persisted in PostgreSQL.
- **Headless Chrome CDP, partial-board run (39/39 checks passed, 1440×900 and 360×800):** signed in with a temporary `@cropveda.test` user; All India showed 18 cards, 13 priced + 5 calm unavailable cards; snapshot "Latest available rates: 30 Oct 2025 · All India" with honest "426 days before today" wording; quota notice "Saved prices are shown where available; refresh again in about 10 minutes."; all 18 grain photos loaded (640×480, HTTP 200 from `/grains`); no horizontal overflow at 1440 or 360 px; tabs (Pulses 5, Oilseeds 5, All 18) and search ("dhan" → Paddy (Dhan), empty state → Clear filters → 18); basket flow: add 1 qt, localStorage stores ids only (`{"wheat":1}`), line value = modal × qty in `en-IN` ₹, stepper +, typed 7, zero reverts, 10001 clamps to 10000, second item, remove, clear, reload persistence; desktop sticky receipt stayed in view at scrollY 900 (top 24 px); state 3 (Punjab) with spent quota showed the curated `MANDI_BUSY` message with wait minutes and Try again (503, no key leak, no overflow), and switching back to All India served the cached board; Overview `mandi-peek` card (4 photos loaded) and sidebar link present; mobile 360×800 single column, fixed bottom bar (1 item · ₹2,525.59), bottom sheet `role=dialog aria-modal=true`, scroll lock, focus in sheet, stepper update, Escape closes + restores scroll + returns focus to the bar, clear hides bar; zero console errors after filtering expected third-party GSI/503 responses. Screenshots reviewed (`desktop-basket.png`, `desktop-busy-error.png`, `mobile-board.png`, `mobile-sheet.png`, `overview-desktop.png`, `mobile-overview.png`).
- **Headless Chrome CDP, full-board run after the quota reset (36/36 checks passed, 1440×900 and 360×800):** a fresh signed-in load joined the single-flight refresh, which used 5 price calls to fill the remaining 5 items and 15 arrival-quantity calls (quota row afterwards: remaining 20 of 40, resetAt `2026-12-30T17:01:26.805Z`); PostgreSQL then held 18 fresh `price:v1:0:*` rows and 15 fresh `qty:v1:0:*` rows. The board rendered **18 priced cards / 0 unavailable** with `notice: null` and `dataAsOf: "2025-10-30"`; the reviewed desktop screenshot shows arrival lines on cards (Wheat 53,614.8 t, Paddy 2,90,297.7 t, Rice 11,429.6 t). All browser checks passed again (photos, tabs/search, full basket arithmetic/limits/persistence, sticky desktop receipt, Overview card + mobile variant, zero console errors), plus the **12-press Tab focus trap** stayed inside the mobile basket sheet every time. The Overview checks (desktop and mobile) await the four lazy photos before asserting so they do not race image loading.
- **Not browser-exercised:** clicking the notice's **Refresh** button (it only renders while a notice is present; the handler calls the same reload path covered by the service/route tests).
- **Automated checks:** `server/test/mandi.test.js` 24/24 pass; all Node suites **151 pass** (AI 25, API 29, artifact cache 10, config 8, Mandi 24, mlClient 3, plantDisease 11, plantKnowledge 4, soil health 8, weather 29 — see [docs/REQUIREMENTS.md](../REQUIREMENTS.md#verification-results-2026-12-30)); lint clean; Vite build succeeded (2294 modules); pytest 23 pass; `npm audit --omit=dev` 0 vulnerabilities.
- **Cleanup:** all temporary `@cropveda.test` users (sessions/rows cascade), screenshots, Chrome profile and temporary probe/test scripts were deleted; the real user account and the live shared `v1` cache rows were left in place so the app starts warm.

## Photo credits

Full table with links is in `web/public/grains/CREDITS.md` and on the Mandi Bhav page. Summary: Wheat © zandland (CC BY-SA 3.0); Paddy © Sengai Podhuvan (CC BY-SA 3.0); Rice © Tesleemah (CC BY-SA 4.0); Maize © Andrey Butko (CC BY-SA 3.0); Jowar © J. Akhil J (CC BY 4.0); Bajra © Sznu (CC BY-SA 4.0); Ragi © Gaurav Dhwaj Khadka (CC BY 4.0); Barley © 국립국어원 / National Institute of Korean Language (CC BY-SA 2.0 kr); Bengal Gram © איתן פרמן (public domain); Tur © David E Mead (CC0 1.0); Black Gram © Sanjay Acharya (CC BY-SA 3.0); Green Gram © Ivar Leidus (CC BY-SA 4.0); Lentil © Justinc (CC BY-SA 2.0); Groundnut © Ivar Leidus (CC BY-SA 4.0); Mustard © Sanjay Acharya (CC BY-SA 3.0); Soybean © 維基小霸王 (CC BY-SA 4.0); Sesamum © Sanjay Acharya (CC BY-SA 3.0); Sunflower © Bobyellow (CC BY-SA 4.0). All files are resized/compressed WebP copies (640×480) of the linked Wikimedia Commons originals; no other edits.

## Known limits

- **Feed lag and state coverage:** CEDA Agmarknet's newest rows can be months behind today's date and some states/items have no trade rows; the board shows the latest available snapshot with its real date and never promises today's price, a specific mandi or the user's nearest market. Prices are modal rates across the selected state (or All India), not district/market-level quotes.
- **Quota and latency:** 40 calls/hour per server key is shared by every user. The first load of a new state can take ~1 minute to fill completely; when quota is spent, uncached states return `MANDI_BUSY` with a wait time and arrival quantities may be missing. Prices refresh in the background, not on every page view.
- **Catalog size:** curated 18 anaaj, not all Agmarknet commodities. Adding items requires a photo, credit, commodity id and catalog/type updates.
- **Planning aid only:** no orders, payments, trader chat, price forecasts or "best mandi" advice. Basket values use modal rates × quintals and ignore mandi fees, transport, moisture/quality deductions and taxes.
- **Images:** photos are illustrative grain photos, not the exact lot or market; credits must stay visible when photos are reused.
