# Feature: Mandi Bhav

## Purpose

Mandi Bhav gives a signed-in farmer or field adviser one place to check wholesale (mandi) rates for 25 Indian anaaj: 10 cereals & millets, 9 pulses and 6 oilseeds. Every item has a locally hosted photo, English and Hindi/local names, and the modal rate per quintal with min–max range and rate date. Users can filter All India (default) or one of the 36 states/UTs, pick a saved calendar day from the date calendar, search or filter by category, and add priced items to an estimate-only **Sale basket** (quintals × modal rate) to plan what their produce could fetch.

Prices come from **data.gov.in** — "Current Daily Price of Various Commodities from Various Markets (Mandi)" (resource `9ef84268-d588-465a-a308-a864a43d0070`), published by the Ministry of Agriculture and Farmers Welfare from Agmarknet — with a key supplied by the user in the server `.env` (`DATA_GOV_API_KEY`). The feed publishes only the current day's prices. The feature is built around a shared PostgreSQL snapshot cache, a single-flight full-feed refresh and honest "latest available" wording:

- The latest board shows the newest snapshot saved from data.gov.in, with its real data-as-of date and how many days before today it is — it never labels old prices as today's rates.
- The date calendar enables only the latest feed day and days whose daily snapshot was actually saved on this server, so a user can revisit saved days without pretending data.gov.in has historical prices.
- A past date with no saved snapshot returns 404 `MANDI_DATE_NOT_ARCHIVED` with a plain-language explanation; a future date is rejected with 400 `MANDI_DATE_AFTER_FEED`.
- There are no arrival quantities or arrival dates in the response (`arrival: null` on every item).

The feature is an information and planning aid only. There is no order, checkout, payment, trader contact or price forecast.

## Configuration

| Variable | Required | Notes |
|---|---|---|
| `DATA_GOV_API_KEY` | For Mandi Bhav | data.gov.in API key. Sent only from the Node server as the `api-key` query parameter; never returned to clients, logged or bundled. When empty the service starts in unconfigured mode: `mandiEnabled` is `false`, the nav/Overview card is hidden, `GET /api/mandi/overview` returns `{ configured: false, items: [] }` and `/mandi` shows the setup card |
| `CEDA_API_KEY` | Legacy fallback only | Read only when `DATA_GOV_API_KEY` is empty; starts with a warning (`mandi.legacy_key_alias`). Prefer `DATA_GOV_API_KEY` |
| `DATA_GOV_BASE_URL` | No | data.gov.in resource URL (default `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070`) |
| `DATA_GOV_TIMEOUT_MS` | No | Per-page request timeout in ms, 2000–180000, default `30000` |
| `MANDI_CACHE_TTL_MINUTES` | No | Latest snapshot (`meta` row) TTL in minutes, 5–10080, default `360` (6 hours) |
| `MANDI_ARCHIVE_TTL_DAYS` | No | How long saved daily snapshots stay available to the calendar, 1–366, default `30`; effective row expiry is `max(cache TTL, archive days)` |
| `MANDI_CACHE_NAMESPACE` | No | Prefix for `mandi_price_cache` keys (default `v1`; sanitised to `[A-Za-z0-9_-]`). Tests use a scratch namespace so they never touch live rows |
| `MANDI_USER_DAILY_LIMIT`, `MANDI_GLOBAL_DAILY_LIMIT` | No | PostgreSQL-backed daily request budgets per user (default 200) and across all users (default 3000) |

```env
DATA_GOV_API_KEY=<your data.gov.in key>
# DATA_GOV_BASE_URL=https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070
# DATA_GOV_TIMEOUT_MS=30000
# MANDI_CACHE_TTL_MINUTES=360
# MANDI_ARCHIVE_TTL_DAYS=30
```

Apply the schema table with `npm run db:setup` (idempotent; creates `mandi_price_cache`) and restart the server. Startup logs report `mandiConfigured: true|false`. No migration is needed for the data.gov.in cache: it uses new `dgov:` keys and leaves older cache rows untouched (they are simply not read by this service).

## Catalog and photos

`server/src/services/mandiCatalog.js` is the single source of truth for categories, states/UTs, item ids, matchers and credits. `web/src/lib/mandi.js` mirrors the state/category lists and item ids for the browser.

| Category | Items (id → English name / local name) |
|---|---|
| Cereals & millets (`cereals`, 10) | `wheat` Wheat / Gehun · `paddy` Paddy (Dhan) / Dhan · `rice` Rice / Chawal · `maize` Maize / Makka · `jowar` Jowar / Sorghum · `bajra` Bajra / Pearl millet · `ragi` Ragi / Finger millet · `kodo` Kodo Millet / Kodo · `kutki` Kutki / Little millet · `barley` Barley / Jau |
| Pulses (`pulses`, 9) | `chana` Bengal Gram / Chana · `tur` Arhar (Tur) / Tur · `urad` Black Gram / Urad · `moong` Green Gram / Moong · `masur` Lentil / Masoor · `matar` Field Pea / Matar · `lobia` Cowpea / Lobia · `sem` Field Bean / Sem · `guar` Guar Seed / Gwar |
| Oilseeds (`oilseeds`, 6) | `groundnut` Groundnut / Moongfali · `mustard` Mustard / Sarson · `soybean` Soybean / Soyabean · `til` Sesamum / Til · `sunflower` Sunflower / Surajmukhi · `castor` Castor / Arandi |

- **States:** `0` = All India (default), `1–36` = states/UTs in the catalog ordering (e.g. 3 Punjab, 9 Uttar Pradesh, 10 Bihar, 23 Madhya Pradesh, 24 Gujarat, 27 Maharashtra, 29 Karnataka, 33 Tamil Nadu, 36 Telangana). The data.gov.in feed lists states by name, so `matchMandiStateIds` maps feed names and known spellings (for example `Orissa` → Odisha, `Keralam` → Kerala, `Pondicherry` → Puducherry, `Andaman and Nicobar` → Andaman & Nicobar Islands, combined `Dadra and Nagar Haveli and Daman and Diu` → both ids 25 and 26) onto these ids. The server validates the id; the client lists the same 37 options.
- **Commodity matching:** `matchMandiCommodity` maps Agmarknet commodity names (for example `Paddy(Common)`, `Jowar(Sorghum)`, `Bengal Gram(Gram)(Whole)`, `Red gram/Arhar/Tur(whole)`, `Ground Nut Seed`, `Sesamum(Sesame,Gingelly,Til)`, `Field Pea`, `Cowpea(Lobia)`) to the 25 catalog items. Pulses list whole-grain and dal/split forms; whole-grain (`primary`) rows win when both exist for a state, split/dal (`secondary`) rows are used only when no whole form is present. Groundnut pods/split forms follow the same secondary rule; groundnut oil, mustard oil, sunflower oil, rice bran and vegetables/non-anaaj commodities are excluded. Unmatched commodities (vegetables, fruits, spices, etc.) are ignored.
- **Images:** 25 self-hosted WebP photos (640×480, ~1.37 MB total) at `web/public/grains/<id>.webp`, served as static `/grains/*`. They are cropped/compressed Wikimedia Commons files under CC BY / CC BY-SA / public domain / CC0; credits live in `web/public/grains/CREDITS.md`, on the page ("Photo credits & data source") and in each item's `credit` object. Because photos are local, CSP stays `img-src 'self' data: blob:` and no remote image requests are made.

## How it works

### data.gov.in contract

- Resource URL: `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070`, called with `GET` and query parameters `api-key=<DATA_GOV_API_KEY>&format=json&limit=<n>&offset=<n>` (`DATA_GOV_BASE_URL` overrides the resource URL).
- Each response is `{ total, count, offset, limit, records: [...] }` (plus provider metadata such as `updated_date`); the parser accepts a bare array or `{ records: [...] }` envelope. Record fields used: `state`, `commodity`, `arrival_date` (`DD/MM/YYYY`), `min_price`, `max_price`, `modal_price` (numeric strings or numbers; `district`, `market`, `variety`, `grade` are present in the feed but not surfaced).
- Live feed observed on 2027-01-01: 8,388 records across 171 commodities and 22 states, all dated `01/01/2027`; fetched as 9 pages of 1,000; Tamil Nadu had 6,315 records and many states had none. All 25 catalog items had at least one All India quote; state coverage is sparse (for the same day: Punjab 1 priced item, Uttar Pradesh 11, Maharashtra 18, Tamil Nadu 3), so state boards show calm `empty` cards for items the feed did not report that day.
- Auth errors: HTTP 401/403, and HTTP 400 whose `error`/`message` mentions key/auth/authoris/authoriz (for example `{"error":"Key not authorised"}` with a bad key, or `{"error":"Authorization field missing"}` with no key), map to `key_invalid`. HTTP 429 maps to `rate_limited` and honours `Retry-After` (seconds or HTTP date, capped at 3600 s; default wait 5 minutes). Other non-OK statuses, timeouts (`AbortSignal.timeout(DATA_GOV_TIMEOUT_MS)`), network errors, unexpected shapes, empty records or a dataset above `MAX_RECORDS` map to `unavailable`.
- The API key travels in the server's outbound query string only. Error text and log messages are passed through a `redact()` helper that replaces the key with `[redacted]`; raw provider bodies and URLs are never returned to clients or logged.

### Request flow (`GET /api/mandi/overview?state=&date=`)

1. `requireAuth` + per-user mandi limiter (60 / 15 min) + PostgreSQL daily mandi budget (`MANDI_USER_DAILY_LIMIT` default 200, `MANDI_GLOBAL_DAILY_LIMIT` default 3000). `Cache-Control: no-store` is set before anything else.
2. Unconfigured → 200 `{ configured: false, items: [] }` (before query validation and before any upstream call).
3. Strict Zod validation of `state` (integer 0–36, default 0; blank state defaults to 0) and optional `date` (`YYYY-MM-DD`, real calendar date on or after `2000-01-01`; blank `date=` is treated as omitted/latest; unknown query keys and duplicate query parameters rejected → 400 `VALIDATION_ERROR` with `fields`).
4. **Cache reads:** load `dgov:<ns>:meta` (anchor + refresh metadata) and list fresh day rows `dgov:<ns>:day:<YYYY-MM-DD>` to build `availableDates` (sorted ascending). `feedAnchorDate` is the fresh meta anchor, or the newest available saved day when meta is missing. The board resolves which day row to serve: for a dated request, the saved day itself if it is older than the anchor, otherwise the anchor/current day; for the latest board, the anchor day.
5. **Saved past day short-circuit:** if the request is for a date older than the anchor and that day row is fresh (not expired), the saved snapshot is returned immediately with no waiting on a live refresh. If meta is stale, a background refresh starts so the latest board still updates later.
6. **Refresh when needed:** if meta is not fresh, or the resolved current-day row is missing/expired, one single-flight refresh starts (or joins the in-flight one), unless a failed refresh is still in its cooldown. The request waits at most `PROGRESS_WAIT_MS = 1500` ms for it and otherwise returns whatever is cached with `refreshing: true`; the page polls while `refreshing` is true. Each refresh fetches the whole feed and stores the day snapshot plus meta in one pass.
7. **Date bounds and archive checks:**
   - `selectedDate > anchorDate` → if a refresh is in flight, return a loading board (`refreshing: true`, `partial: true`); otherwise 400 `MANDI_DATE_AFTER_FEED` with `fields.date = "Choose a date on or before YYYY-MM-DD."`.
   - `selectedDate < anchorDate` and no fresh saved day row → 404 `MANDI_DATE_NOT_ARCHIVED` with an exposed explanatory message naming data.gov.in's current-day-only feed.
   - `selectedDate === anchorDate` (or latest board with no date) needs a fresh current-day row; while loading returns a loading board, otherwise falls back to the 503 error mapping below.
8. The overview DTO is built from the resolved day snapshot: all 25 catalog items with `status: "ok"` (priced), `empty` (feed had no matching trade for that item in the state/day) or `unavailable` (no snapshot yet). `dataAsOf` is the newest price date across available items; `fetchedAt` is the snapshot's fetch time. `stale` is true when meta is not fresh, a refresh failed or a refresh is still running; `partial` is true for loading boards where no snapshot is available yet.

### Refresh algorithm and cache keys

All budget constants live at the top of `server/src/services/mandi.js`:

| Constant / rule | Value | Why |
|---|---|---|
| Page size | `PAGE_LIMIT = 1000` | data.gov.in's supported page size; the live feed is ~9 pages |
| Page concurrency | `PAGE_CONCURRENCY = 3` | Bounded parallel page fetches after the first page discovers `total` |
| Page cap | `MAX_PAGES = 40`, `MAX_RECORDS = 40000` | Hard ceiling on a refresh; a larger dataset fails with `unavailable` instead of unbounded work |
| Per-request timeout | `DATA_GOV_TIMEOUT_MS` default 30000 ms | Every page call uses `AbortSignal.timeout(timeoutMs)` |
| Refresh model | one single-flight full-feed refresh (`refreshJob`) | Every successful fetch stores the current day snapshot and meta; no per-state or per-item upstream calls |
| Request wait | `PROGRESS_WAIT_MS = 1500` ms | Keeps the API responsive; the full feed completes in the background and the page polls every ~3 s |
| Retry cooldown | `REFRESH_RETRY_COOLDOWN_MS = 60 s` | After a failed refresh the feed is not retried on every poll; a 429 cooldown uses `max(60 s, retryMinutes × 60 s)` |
| Rate-limit default | `RATE_LIMIT_RETRY_MINUTES = 5` | Used when HTTP 429 has no usable `Retry-After` |
| Cache metadata | `dgov:<ns>:meta`, TTL `MANDI_CACHE_TTL_MINUTES` default 360 min | Stores `{ anchorDate, records, matched, pages, updatedAt, fetchedAt }` |
| Daily archive | `dgov:<ns>:day:<YYYY-MM-DD>`, TTL `max(cache TTL, MANDI_ARCHIVE_TTL_DAYS × 86400000)` (default 30 days) | Stores `{ date, quotes, counts: { records, matched, fetched }, updatedAt, fetchedAt }`; one row per feed day, shared by all states and users |
| Aggregation | per state + catalog item and All India (state `0`) | For each group, the latest `arrival_date` among matching rows wins; modal is the rounded average of that day's modal prices, min is the smallest min, max is the largest max; whole-grain (`primary`) form rows are preferred over split/dal (`secondary`) rows |
| In-memory mirror | `memoryRows` map keyed by cache key | Newest write wins; if PostgreSQL read/write fails mid-process the in-memory copy keeps serving and a warning is logged |

There is no hourly quota counter for data.gov.in (the provider returns no `ratelimit-*` headers). Abuse protection comes from the route's per-user limiter, the PostgreSQL daily request budgets and the single-flight TTL cache; an HTTP 429 from data.gov.in is handled with the retry cooldown above.

**Cache table:** rows live in the existing `mandi_price_cache (cache_key PK, payload JSONB, fetched_at, expires_at)` table (no migration). Keys use the `dgov:` prefix, so old CEDA-era `price:`/`qty:`/`hprice:`/`hqty:`/`anchor:`/`quota:`/`empty:` rows are never read or mixed in. The app never deletes rows on a timer; expired rows are ignored (and treated as unavailable) and were valid only while `expires_at > now()`. `MANDI_CACHE_NAMESPACE` lets tests use a scratch namespace.

**Upstream errors.** `key_invalid` from 401/403 or auth-rejection 400; `rate_limited` from 429; everything else (other non-OK status, timeout, network error, unexpected shape, empty feed, over-limit dataset) → `unavailable`. Logs contain only event names, kinds, counts and redacted short error messages.

### Notices, stale and partial behaviour

Cached data always wins over an error page:

- **Loading with nothing cached** — 200 with `refreshing: true`, `partial: true`, all items `unavailable`, and one of these notices:
  - latest: `Fetching the latest mandi rates for ${state} from data.gov.in. Cards fill in as each anaaj arrives.`
  - dated: `Fetching mandi rates for ${state} on ${YYYY-MM-DD} from data.gov.in. Cards fill in as each anaaj arrives.`
- **Refreshing with saved data** — 200 with `refreshing: true` and notice `Showing the last saved prices for this state while fresh rates load from data.gov.in.` (dated: `Showing the last saved prices for ${date} while fresh rates load from data.gov.in.`); the UI polls and updates when the refresh completes.
- **Key rejected with saved data** — 200 with `stale: true` and notice `Showing the last saved prices for this state. data.gov.in rejected the server API key, so live rates cannot refresh until DATA_GOV_API_KEY is updated.` (dated variant uses `${date}`). The key value is never included.
- **Rate limited with saved data** — 200 with `stale: true` and notice `The data.gov.in mandi price feed is busy right now. Showing the last saved prices for this state; refresh again in about N minute(s).` (or `a little later` when no wait is known; dated variant uses `${date}`).
- **Feed unreachable with saved data** — 200 with `stale: true` and notice `Showing the last saved prices for this state. The live data.gov.in feed could not be reached just now; saved rates remain available.` (dated variant uses `${date}`).
- **Nothing cached and no refresh running** — curated exposed errors:
  - key rejected → 503 `MANDI_KEY_INVALID`: `The data.gov.in API key was rejected. Check DATA_GOV_API_KEY on the server.`
  - rate limited → 503 `MANDI_BUSY`: `The data.gov.in mandi price feed is busy right now. Please try again in about N minutes.` (or `Please try again shortly.`)
  - otherwise → 503 `MANDI_UNAVAILABLE`: `Mandi prices are not available right now. Please try again shortly.`
  - unconfigured service-level guard → 503 `MANDI_NOT_CONFIGURED` (the route normally answers 200 `{ configured: false, items: [] }` first).
- **Saved past day** — 200 with the saved snapshot, `selectedDate` set, `stale: false`, `refreshing: false`, no notice; no upstream call is awaited.
- **State with no rows for an item** — item `status: "empty"`, `price: null`; the card stays calm and is not counted as an error.

### Overview DTO

`{ configured, provider, state, source, categories, selectedDate, feedAnchorDate, availableDates, dataAsOf, fetchedAt, stale, partial, refreshing, notice, items[] }`.

- `provider` is `"data-gov-in"`; `source` is `{ name: "data.gov.in", priceNote: "Daily modal (most common) rate per quintal in rupees from the Ministry of Agriculture and Farmers Welfare (Agmarknet) on data.gov.in." }`.
- `selectedDate` is `null` for the latest board and `YYYY-MM-DD` for a dated board; `feedAnchorDate` is the fresh feed anchor date or `null`; `availableDates` is the sorted list of fresh saved day keys (including the latest anchor day when saved).
- Each item includes `id`, `name`, `localName`, `category`, `image`, `imageAlt`, `credit`, `status` (`ok | empty | unavailable`), `stale`, `price` (`{ modal, min, max, date }` or `null`, ₹ per quintal), `arrival` (always `null`). There is no `commodityId` field.
- Full field table and error codes are in [docs/API.md](../API.md#get-apimandioverview).

## Sale basket (e-commerce-style cart)

The basket is a browser-only price estimator, not a marketplace:

- **Add** — any priced card shows a stepper: "Add to basket" adds 1 quintal; then minus/plus buttons and a typed quantity field (integers 1–10,000; out-of-range/zero typed values revert, `10001` clamps to `10000`). Removing the last quintal (minus at 1 or remove button) drops the line.
- **Persistence** — `localStorage` key `cropveda.mandiBasket.v1` stores only `{ [itemId]: quintals }` (e.g. `{"wheat":3}`). Invalid ids/quantities are discarded on load; prices are never stored or accepted from the client. The basket survives reloads and is shared across state/date filters (an item with no price in the selected state/date shows a dash and is excluded from the estimated value).
- **Totals** — line value = server modal rate × quintals; total quintals and estimated value sum all priced lines, formatted with `en-IN` grouping and ₹ (up to 2 decimals).
- **Desktop (>1220 px)** — sticky side receipt (`Basket estimate`) with item photo, name, local name, modal rate, stepper, quantity input, line value, remove button, total quintals, estimated value, "Estimate only: modal rate × your quintals. No order is placed and no payment is taken." disclaimer and Clear basket. The basket column stretches to the grid height so the sticky panel stays in view while scrolling the board.
- **Mobile / narrow (≤1220 px)** — a fixed bottom bar appears only when the basket has items, showing count, estimated value and "View basket". It opens a bottom-sheet modal (`role="dialog"`, `aria-modal="true"`, `aria-label="Sale basket"`): body scroll locked, focus moved into the sheet, Tab cycles inside it, Escape or close/scrim returns focus to the bar button and closes, scrim click works, and Clear basket hides the bar and restores scroll.
- **Accessibility** — steppers are labelled groups, quantity inputs have descriptive labels, live announcements confirm adds and removals, and the estimate disclaimer is always visible inside the basket.

## Mandi Bhav page (`/mandi`)

- **Entry points:** sidebar nav item **Mandi Bhav** and an Overview `mandi-peek` card with a strip of four grain photos and an "Open Mandi Bhav" link. Both appear only when `mandiEnabled` is true; direct visits to `/mandi` when unconfigured show the setup card ("Mandi Bhav is not connected yet" with `DATA_GOV_API_KEY` server-side instructions and a "Check again" action) while the rest of the app works normally.
- **Header:** eyebrow "Mandi Bhav · Anaaj price board", title "Mandi Bhav", lede explaining wholesale rates for 25 anaaj — cereals, pulses and oilseeds — in rupees per quintal from data.gov.in, the state/date pickers and the estimate basket.
- **State selector:** All India default plus 36 states/UTs; changing state fetches that state's overview for the currently selected date (or the latest board). Selection is not persisted.
- **Date calendar (`MandiCalendar` in `MandiPage.jsx`):** compact trigger beside the state picker showing "Latest available" or the chosen date (`DD Mon YYYY`), `aria-haspopup="dialog"`, `aria-expanded`, connected to a `role="dialog"` popover. The popover has month navigation clamped between the earliest saved day (or latest day) and the latest feed month, a Sunday-first 7-column day grid, localized day labels via `Intl`, `aria-pressed` selection, and the "latest feed date" dot. **Only the latest feed day and days present in `availableDates` are enabled**; every other day is disabled and labelled "not saved", with a hint explaining that data.gov.in shares only the current day's prices so only the latest day and saved days can be opened. Arrow keys move between enabled days; Escape or an outside click closes it; selecting a day or Escape returns focus to the trigger. The footer shows "Latest feed date: {date}", the saved-days hint and a **Show latest available** reset. Selecting a saved day `YYYY-MM-DD` requests `?state=<id>&date=YYYY-MM-DD`; selecting the latest day or reset returns to `?state=<id>` (no `date`).
- **Snapshot banner:** latest board — e.g. "Latest available rates: 01 Jan 2027 · All India" with "Modal (most common) mandi rate per quintal (100 kg) from data.gov.in." when current (≤2 days old), or "Feed snapshot from data.gov.in, N days before today. Newer daily rates are not in the feed yet, so these are the latest available. Modal rate per quintal (100 kg)." with lag styling when older. Dated board — "Mandi rates for {date} · {state}" with "Modal (most common) mandi rate per quintal (100 kg) for {date}, from data.gov.in."; a day with no matching trade shows "No trade reported for {date}" with a calm explanation instead of the lag style. Loading and empty states use data.gov.in wording.
- **Notice strip:** server notice (`role="status"`) plus a **Refresh** button that reloads the overview — never an upstream bypass. It is hidden while `refreshing` (the page polls every ~3 s and shows the loading notice); after a failure it reappears with the refresh action.
- **Filters:** category tabs (`All anaaj`, `Cereals & millets`, `Pulses`, `Oilseeds`, with counts, `aria-pressed`), debounced search across English and local names, clear-search button, and an empty state ("No anaaj matches that filter" + Clear filters).
- **Cards (3-column grid on desktop, single column on mobile):** grain photo (640×480, descriptive alt, lazy loaded), category tag, English name + local name, status pill, modal rate large with "per quintal", min–max range, rate date, stale/empty/unavailable messaging, and the basket stepper or "Add to basket" button. There is no arrival-quantity line. Unpriced cards stay calm (no fake numbers, no broken layout): empty cards say "No trade reported for this state on {date}." (dated) or "No trade reported for this state in the latest data.gov.in feed."; loading cards say "Fetching the rate for {date} from data.gov.in…" or "Fetching the latest rate from data.gov.in…".
- **Loading state:** skeleton cards with a polite `role="status"` "Fetching latest mandi rates…" message; a new state or date request shows the skeleton while the response is pending and clears on error.
- **Error state:** styled alert with the server's curated safe message (for example the 404 not-archived message, 503 key/busy/unavailable message, or the 400 after-feed message), a **Show latest available** action when the error is `MANDI_DATE_NOT_ARCHIVED` or `MANDI_DATE_AFTER_FEED` (otherwise **Try again**), and a note that prices are cached on the server and shared across users and that the latest day and saved days load straight from the cache. No key or raw upstream detail is ever shown.
- **Footer:** `<details>` "Photo credits & data source" listing each item's photo author/license/source link plus the data.gov.in (Agmarknet, Ministry of Agriculture and Farmers Welfare) data note and estimate-only disclaimer.
- **Announcements:** a visually hidden `aria-live="polite"` status region confirms basket changes.

## Files involved

| Path | Role |
|---|---|
| `server/src/services/mandiCatalog.js` | Frozen categories, 37 states/UTs, 25-item catalog with local photos, alt text and credits; data.gov.in state/commodity matchers (including whole vs split/dal forms); `MANDI_MIN_DATE` and `isValidMandiDate` |
| `server/src/services/mandi.js` | data.gov.in client, pagination caps, record normalisation and snapshot aggregation, `parseDataGovDate`/`extractDataGovRecords`/`normalizeDataGovRecords`/`buildDataGovSnapshot`, key redaction, single-flight full-feed refresh, `dgov:` meta/day cache, archive date listing, notice logic, latest/dated overview resolution, `toMandiAppError`, `dateAfterFeedError`, `dateNotArchivedError` |
| `server/src/routes/mandi.js` | `GET /api/mandi/overview?state=&date=`, auth + limiter + daily budget, `no-store`, validation, safe error mapping |
| `server/src/validation.js` | `mandiOverviewQuerySchema` (strict `state` 0–36 default 0, optional `date` with blank-as-omitted and real-date/2000-01-01 checks) |
| `server/src/errors.js` | `AppError` optional `expose` override so curated Mandi error messages reach users |
| `server/src/config.js`, `.env.example` | DATA_GOV/Mandi env parsing, legacy `CEDA_API_KEY` alias and documentation |
| `server/src/app.js`, `server/src/index.js`, `server/src/routes/auth.js` | Router mounting, `mandiEnabled` in `/api/meta` and session config, boot DB check, startup log |
| `schema.sql`, `server/scripts/setupDb.js` | `mandi_price_cache` table + index; setup/boot verification (table unchanged; new `dgov:` keys) |
| `web/src/pages/MandiPage.jsx` | Price board, date calendar popover (`MandiCalendar`), snapshot/notices/cards, filters, polling, sticky basket, mobile bar + bottom sheet, setup gate/error/loading states |
| `web/src/lib/mandi.js` | State/category mirror, 25 item ids, basket sanitise/load/save, ₹/quintal/date formatters, data-age/clamp helpers, ISO date parsing and calendar month/weekday/label helpers |
| `web/src/styles/mandi.css` | Page layout, snapshot/notice styles, date calendar trigger, saved-day hint and popover, card grid, basket receipt, bottom bar, sheet, skeletons, responsive rules |
| `web/src/App.jsx`, `web/src/components/AppShell.jsx`, `web/src/pages/OverviewPage.jsx`, `web/src/pages/LandingPage.jsx`, `web/src/pages/PrivacyPage.jsx` | `/mandi` route, nav item, Overview `mandi-peek` entry card, public/privacy data-source wording |
| `web/public/grains/*.webp`, `CREDITS.md` | 25 local grain photos and attribution |
| `web/src/i18n/hi/mandi.js`, `web/src/i18n/hi/{overview,public,security}.js`, `web/src/i18n/server.js` | Hindi copy for the board, saved-days calendar, notices, errors and dynamic data.gov.in server messages |
| `server/test/mandi.test.js` | 35 tests across 6 suites: catalog/matchers, records/snapshots, configuration, data.gov.in service/cache/refresh/archive/stale behaviour, unconfigured routes and configured routes |
| `server/test/helpers.js` | Test env blanks both `DATA_GOV_API_KEY` and `CEDA_API_KEY` so tests never call data.gov.in |

## How to use it

1. Put `DATA_GOV_API_KEY` in `.env` (server-side only) and run `npm run db:setup` once if you have not applied the schema (the `mandi_price_cache` table is unchanged for data.gov.in; the new `dgov:` keys avoid old rows).
2. Restart the server and confirm the "CropVeda AI server listening" log line says `mandiConfigured: true` and `GET /api/health` is ok.
3. Sign in and open **Mandi Bhav** from the sidebar or the Overview card.
4. Pick a state (All India by default). The first load of the day fetches the full data.gov.in feed (~9 pages, a few seconds) in one background job; while it runs skeletons/loading cards show and the page fills in automatically. Once cached, the board loads from PostgreSQL instantly for every state.
5. Optional: open the **Mandi date** calendar. Only the latest feed day (marked with the dot) and days already saved on this board are enabled; the footer hint explains why. Pick a saved day to see that day's stored snapshot immediately, or use **Show latest available** to return. A day never saved returns a clear "not saved" error card with the same reset action.
6. Read the snapshot banner before trusting rates: the latest board names the data-as-of date and how many days before today it is; dated boards name the selected day.
7. Filter/search by category or name, then add planned quantities to the basket. Treat the basket total as an estimate at the shown modal rates (for the selected day when a date is chosen), not an offer or sale.
8. Click **Refresh** after a failed refresh to retry; if the feed is busy (`MANDI_BUSY`), the notice says how many minutes to wait. A saved snapshot stays available even when data.gov.in is down or the key is rejected.

## Errors and edge cases

| Situation | API behaviour | UI behaviour |
|---|---|---|
| No `DATA_GOV_API_KEY` (and no legacy `CEDA_API_KEY`) | 200 `{ configured: false, items: [] }` | Setup card with server-side instructions; nav/card hidden |
| Invalid `state`, invalid date, duplicate or unknown query key | 400 `VALIDATION_ERROR` with `fields` (`fields.date = "Choose a valid date."` for a bad date or one before `2000-01-01`) | Inline error card (client only sends valid ids/dates) |
| `date` after the feed anchor | 400 `MANDI_DATE_AFTER_FEED` with `fields.date = "Choose a date on or before YYYY-MM-DD."` and message naming the anchor date | Error card with the localized message and **Show latest available**; calendar disables unsaved/future days |
| Past `date` with no saved snapshot | 404 `MANDI_DATE_NOT_ARCHIVED` (exposed message explains data.gov.in publishes only the current day's prices and suggests the latest or a saved day) | Error card with the localized message and **Show latest available** |
| Saved past `date` whose row has expired after `MANDI_ARCHIVE_TTL_DAYS` | Treated as not archived → 404 `MANDI_DATE_NOT_ARCHIVED` | Same as above |
| Day with no matching trade rows | 200, 25 items with `status: "empty"`, `dataAsOf: null` (or whatever prices exist for other items) | Calm empty/partial cards |
| Not signed in | 401 `UNAUTHENTICATED` (enforced before Mandi parsing and before unconfigured response) | Redirect to `/login` |
| Route limiter exceeded | 429 `RATE_LIMITED` | Error card with Retry-After-aware retry copy |
| Daily user/global budget spent | 429 `RATE_LIMITED` (budget middleware) | Error card with retry copy |
| No cache yet, feed busy (HTTP 429) | 503 `MANDI_BUSY` with retry minutes | Error card showing the curated message and Try again |
| No cache yet, key rejected (401/403/auth-400) | 503 `MANDI_KEY_INVALID` (names `DATA_GOV_API_KEY`, never the key) | Error card with safe message |
| No cache yet, feed down/timeout/bad shape/empty/too large | 503 `MANDI_UNAVAILABLE` | Error card with "Please try again shortly" + Try again |
| Saved snapshot exists, feed busy | 200, `stale: true`, busy notice with wait | Board + notice with Refresh |
| Saved snapshot exists, key rejected | 200, `stale: true`, key notice | Board + notice; saved prices still usable |
| Saved snapshot exists, feed outage | 200, `stale: true`, outage notice | Board + notice |
| Item has no trade rows in state/day | Item `status: "empty"` | Calm "No trade reported…" card, not counted as an error |
| DB read/write hiccup during cache use | Logged at warn; in-memory mirror serves current rows | Board keeps working with fetched data |
| Arrival quantity | Not provided by this feed; `arrival: null` | No arrival line rendered |
| Basket has item with no price in current state/date | Not priced in current response | Line shows a dash and is excluded from estimated value; still listed with stepper/remove |
| Corrupt/old `localStorage` basket | Ignored/sanitised client-side | Empty or validated basket; no crash |

## Tests

`server/test/mandi.test.js` — **35 tests in 6 suites** (all with scratch cache namespace `test`, fake `fetchImpl`, and real Supabase DB; they never call data.gov.in or touch live `v1` rows):

- **Mandi catalog and data.gov.in matchers (4):** 25 anaaj with local photos/credits and 25 WebP files present; state names and aliases map to state ids; every catalog item matches its real data.gov.in commodity label and whole-grain vs split/dal forms separate correctly; vegetables and non-anaaj commodities are excluded.
- **data.gov.in records and snapshots (7):** `DD/MM/YYYY` parsing through the date validator; record extraction from the data.gov.in envelope; normalisation/filtering of raw records; latest-day aggregation per state + All India with whole-grain preference; combined union territory rows map to both ids; anchoring on the newest dated modal price even when no catalog row matches; `toMandiAppError` wraps failures and passes `AppError` through.
- **Mandi configuration (3):** `DATA_GOV_API_KEY` and data.gov.in defaults parsed from env; `CEDA_API_KEY` used only as a legacy fallback; overrides normalised and validated (base URL trailing slash, timeout/TTL/archive bounds, cache namespace).
- **Mandi service, data.gov.in (15):** unconfigured service never calls upstream; legacy alias logs a warning; pagination of the full feed aggregates quotes and writes meta + day rows; single-flight refresh and loading board while feed is slow; auth/HTTP/network/shape failures mapped without leaking the key; 429 → `MANDI_BUSY` retry countdown and recovery; 429 without Retry-After defaults to 5 minutes; saved snapshot served with honest notices on failure; clean failure when every saved snapshot is expired; archived day served immediately while a stale feed refreshes in the background; saved archive days and `availableDates` listing plus bad-date rejections; expired/malformed day rows ignored in `availableDates`; each new feed day archived and shared cache readable from a fresh instance; newest saved day fallback when meta is missing; in-memory mirror when the database is unavailable.
- **Mandi routes (unconfigured) (1):** hides Mandi Bhav, requires sign-in and reports `{ configured: false, items: [] }`.
- **Mandi routes (configured) (5):** advertises Mandi Bhav and requires sign-in; latest overview for All India and a chosen state; strict validation of state/date/duplicate/extra query params; archived calendar days plus future and unsaved-date handling; upstream rate limit and key rejection mapped to safe 503 responses.

Run with `node --test --test-concurrency=1 server/test/mandi.test.js` or `npm test`.

## Verification (2027-01-01) — data.gov.in migration

- **Live data.gov.in fetch through the local Node server (real `DATA_GOV_API_KEY`, temp user removed afterwards):** the feed returned 8,388 records across 171 commodities and 22 states, all dated `01/01/2027`, fetched as 9 pages of 1,000. Live API check suite **57/57 passed**: latest All India 200 in ~5.0 s with anchor `2027-01-01`, `availableDates: ["2027-01-01"]`, 25 priced items / 0 empty / 0 unavailable, all 25 local WebP paths, `arrival: null` and no `commodityId`; state checks `3` (Punjab, 1 priced), `9` (Uttar Pradesh, 11 priced), `27` (Maharashtra, 18 priced), `33` (Tamil Nadu, 3 priced) all returned 25 items with `no-store`; dated anchor `?state=3&date=2027-01-01` returned matching prices; unsaved past date `2025-06-15` → 404 `MANDI_DATE_NOT_ARCHIVED` (exposed message); future date `2027-01-02` → 400 `MANDI_DATE_AFTER_FEED`; invalid `state`/`date`/extra key/duplicate params → 400 `VALIDATION_ERROR`; blank `date=` treated as latest; unauthenticated → 401; `/api/meta` exposed only `mandiEnabled: true`; response headers/body, page HTML, built JS bundle, and server/ML logs contained no API key, no `api-key=` marker and no upstream host; strict CSP present (`default-src 'self'`, no `unsafe-eval`).
- **Real-data snapshot example:** All India wheat modal ₹2,916.20 (min ₹1,950, max ₹9,200, date 2027-01-01). (Values move daily with the feed.)
- **Automated checks:** `npm run lint` clean; `node web/scripts/check-i18n.mjs` passed (1,340 keys, 909 literal `t()` calls across 47 files); `npm run build` succeeded (2,318 modules; `web/dist/assets/index-BcYGdVCQ.js` 698.71 kB / gzip 196.64 kB, `index-DqLOiVWS.css` 145.58 kB / gzip 32.01 kB; only the pre-existing >500 kB chunk warning); `npm test` full run **172 tests, 171 pass, 1 fail** (27 suites; the single failure was a transient remote Supabase timeout in `plantDisease.test.js`, whose standalone re-run passed **11/11**; `server/test/mandi.test.js` passed **35/35** in 6 suites, scratch namespace `test`, fake data.gov.in fetch, real Supabase DB); `npm run test:py` 28 passed; `npm audit --omit=dev` 0 vulnerabilities.
- **Production redeploy and smoke (Vercel, 2027-01-01):** `DATA_GOV_API_KEY` stored as a Production Secret and legacy `CEDA_API_KEY` removed; fresh production deploy ready in 195.9 s at `https://cropveda-ai.vercel.app`. Production smoke (temporary `@cropveda.test` user deleted) **65/65 checks passed**: latest All India 200 in 575 ms from the shared PostgreSQL snapshot (25 priced items, anchor/`dataAsOf` `2027-01-01`, `availableDates: ["2027-01-01"]`, all 25 local WebP paths, `arrival: null`, no `commodityId`; wheat modal 2916.2 / min 1950 / max 9200), states 3/9/27/33 → 1/11/18/3 priced, dated anchor 200, unsaved `2025-06-15` → 404 `MANDI_DATE_NOT_ARCHIVED`, future `2027-01-02` → 400 `MANDI_DATE_AFTER_FEED`, invalid/extra/duplicate params → 400 `VALIDATION_ERROR`, blank `date=` latest, unauthenticated 401, `/api/meta` `mandiEnabled: true`, `Cache-Control: no-store`, strict CSP + security headers, `/privacy` and `/mandi` 200, no API key/`api-key=`/`api.data.gov.in` in API responses, production HTML, JS bundle or Vercel runtime logs (50 log lines checked).
- **Browser check of the production build against a temporary fixture API** (headless Chrome CDP at 1440×900, 768×900 and 360×800, Hindi toggle; fixture `/api/auth/session`, `/api/meta` and `/api/mandi/overview` — no DB or data.gov.in network calls): **65/65 checks passed**, zero console errors/exceptions. Covered: 25 cards and all 25 local WebP photos loading (640×480), category tabs/counts and search, basket flow and persistence, sticky desktop receipt and mobile bar/bottom sheet, calendar enabling only `availableDates` + latest anchor, saved-day selection, saved-day hint, state change keeping the date, dated/empty boards, disabled future/unsaved days, 404 error card + **Show latest available** recovery, keyboard/Escape/outside-click/focus return, 360/768/1440 layout without horizontal overflow, Hindi copy, and no API key or upstream host in browser requests.
- **Screenshots reviewed:** desktop/latest, desktop calendar open, saved-day and not-archived error states, Hindi calendar, tablet/360 calendar, 360 dated board, dated/empty boards.
- **Not tested live:** a multi-day archive (only one saved day `2027-01-01` exists at verification time), forced live data.gov.in 429/5xx/timeout against the production deployment, and production browser rendering with the live key (the production API smoke passed 65/65, while the browser check used a local fixture API; details in [deployment.md](deployment.md)).

## Photo credits

Full table with links is in `web/public/grains/CREDITS.md` and on the Mandi Bhav page. Summary: Wheat © zandland (CC BY-SA 3.0); Paddy © Sengai Podhuvan (CC BY-SA 3.0); Rice © Tesleemah (CC BY-SA 4.0); Maize © Andrey Butko (CC BY-SA 3.0); Jowar © J. Akhil J (CC BY 4.0); Bajra © Sznu (CC BY-SA 4.0); Ragi © Gaurav Dhwaj Khadka (CC BY 4.0); Kodo Millet © Tonynirappathu (CC BY 4.0); Kutki © Tonynirappathu (CC BY 4.0); Barley © 국립국어원 / National Institute of Korean Language (CC BY-SA 2.0 kr); Bengal Gram © איתן פרמן (public domain); Tur © David E Mead (CC0 1.0); Black Gram © Sanjay Acharya (CC BY-SA 3.0); Green Gram © Ivar Leidus (CC BY-SA 4.0); Lentil © Justinc (CC BY-SA 2.0); Field Pea © Billjones94 (CC BY-SA 4.0); Cowpea © Shagil Kannur (CC BY-SA 4.0); Field Bean © Shagil Kannur (CC BY-SA 4.0); Guar Seed © Ton Rulkens (CC BY-SA 2.0); Groundnut © Ivar Leidus (CC BY-SA 4.0); Mustard © Sanjay Acharya (CC BY-SA 3.0); Soybean © 維基小霸王 (CC BY-SA 4.0); Sesamum © Sanjay Acharya (CC BY-SA 3.0); Sunflower © Bobyellow (CC BY-SA 4.0); Castor © Unknown author (public domain). All files are resized/compressed WebP copies (640×480) of the linked Wikimedia Commons originals; no other edits.

## Known limits

- **Current-day-only feed and archive:** data.gov.in publishes only the current day's prices. The calendar can open the latest feed day and days whose snapshots this server actually saved while running; a past day is never fetched from upstream. Saved day rows are kept for `MANDI_ARCHIVE_TTL_DAYS` (default 30) and expire afterwards; the archive starts with whatever days were saved from the moment this version was deployed. There is no historical backfill and no price-history chart.
- **State coverage and aggregation:** many states report only a subset of the 25 anaaj on a given day (for example Punjab reported 1 of 25 for 2027-01-01), so items without trade show calm empty cards. Prices are modal rates averaged across mandis in the selected state (or All India), min is the lowest min and max the highest max across those mandis; they are not a specific mandi quote and there is no district/market filtering. `arrival` is always `null` because the data.gov.in feed does not include arrival quantities.
- **Refresh and latency:** each refresh downloads the entire current feed (up to 40 pages / 40,000 records; live ~9 pages / ~8,400 records) in one single-flight job. The first request of a day can take several seconds; subsequent requests are served from PostgreSQL instantly for every state. There is no hourly quota, but the server adds a 60 s cooldown after a failed refresh and a 5-minute default cooldown (or `Retry-After`) after HTTP 429; if nothing is cached at all, that surfaces as 503 `MANDI_BUSY`. A saved snapshot stays usable with a notice when data.gov.in is busy, key-rejected or unreachable.
- **Rejections:** dates after the feed anchor return 400 `MANDI_DATE_AFTER_FEED`; past dates without a fresh saved snapshot return 404 `MANDI_DATE_NOT_ARCHIVED`. The calendar therefore disables all days except the latest feed day and saved days.
- **Catalog size:** curated 25 anaaj (every anaaj-type commodity matched in the live data.gov.in feed at migration time), not all Agmarknet commodities; vegetables, fruits, spices, oils and other non-anaaj items are excluded. Adding items requires a photo, credit, matcher and catalog/type updates.
- **Planning aid only:** no orders, payments, trader chat, price forecasts or "best mandi" advice. Basket values use modal rates × quintals and ignore mandi fees, transport, moisture/quality deductions and taxes.
- **Images:** photos are illustrative grain photos, not the exact lot or market; credits must stay visible when photos are reused.
