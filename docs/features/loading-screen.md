# Feature: Branded loading screen

## Purpose

Show a CropVeda AI loading experience instead of a blank page or plain spinner while the browser boots and the app checks the session. The screen carries the same field-note editorial style as the public home: parchment background, forest green, terracotta and ochre soil layers, Fraunces headings and practical status copy.

## How it works

- **Pre-React splash (`web/index.html`)**: the `#root` element contains a small static splash before the bundle runs: the CropVeda AI mark, brand name, three soil-strata bars and “Preparing your field desk…”. Its CSS is inline, loads no network assets and uses only the existing palette. React replaces it when the app mounts.
- **Session/boot loader (`FullPageLoader`, `AppShell.jsx`)**: shown on `/login` and `/signup` while the session check runs (“Checking your session…”) and on protected routes while the app boots (“Opening CropVeda AI…”). Public `/` still renders the landing page immediately.
- **Left column**: mono eyebrow, large Fraunces heading derived from `label` (without the trailing ellipsis), a supporting line from `detail`, and three soil-strata progress bands (green, ochre, terracotta) that fill in sequence and loop. Each route passes its own detail copy from `App.jsx`.
- **Right column**: a tilted field-note card (“Reading the ground”, `FIELD NOTE · 00`) with an inline SVG soil profile (sun, sprouts, roots, horizon lines and pebbles), a moving scan beam, a “Sample 01 · Soil profile” chip and a footer with a spinner dial. `HorizonArt` sits behind the card as the horizon base.
- **Compact variant**: `FullPageLoader` without `full` renders the older centred mark + spinner + label for callers that need an inline loader.
- **Accessibility and motion**: the page loader is a `role="status"` `aria-live="polite"` region; the heading and detail copy are read, while the decorative header, progress and plate are hidden from assistive technology. With `prefers-reduced-motion: reduce`, the scan beam is hidden, progress bands are static, and the dial spinner stops animating; the pre-React splash also switches to static bars.

## Files involved

| File | Role |
|---|---|
| `web/index.html` | CSP-safe inline pre-React splash (mark, brand, strata bars, status line) |
| `web/src/components/AppShell.jsx` | `FullPageLoader` and the `LoadingPlate` soil-profile field note |
| `web/src/App.jsx` | Passes labels and supporting copy for session checks and protected-route boot |
| `web/src/styles/loader.css` | Full-page loader layout, field-note card, strata animation, responsive and reduced-motion rules |
| `web/src/main.jsx` | Imports `loader.css` |

## How to use

No user action is needed; the screens appear automatically while `/api/auth/session` is pending. To inspect them locally, open `/login`, `/signup` or a protected route such as `/soil` with the API slowed or paused. The splash can be seen by disabling JavaScript or loading the page on a slow connection.

## Configuration

No environment variables, database fields or API changes are required. The inline pre-React `<style>` relies on the existing CSP `style-src 'self' 'unsafe-inline'`; no inline script, remote font, remote image or external stylesheet is added. The only script in `index.html` remains the external `/src/main.jsx` module.

## Errors and edge cases

- If the session check fails, `/login` and `/signup` still render `BootError` with a **Try again** action; the loader is not shown forever.
- If the bundle cannot load, the pre-React splash remains as a static branded screen because it is plain HTML/CSS.
- On short mobile viewports the page can scroll instead of clipping; safe-area insets are respected. At 360 px the card switches to a compact single-column layout.
- A signed-out visit to `/` never waits on the full-page loader.

## Tests

- `npm run lint` and `npm run build` pass.
- Headless Chrome (CDP) against the production build with `/api/auth/session` delayed 20 s:
  - Desktop 1440×900: `Checking your session` loader, document 1440×900, no horizontal overflow, screenshot reviewed.
  - Tablet 768×900 and mobile 360×800: single-column layout, no horizontal overflow, screenshots reviewed.
  - `/soil` boot: `Opening CropVeda AI` heading and supporting copy render correctly.
  - Reduced motion at 1440×900: scan beam hidden, static progress bands and spinner, layout unchanged.
  - Pre-React splash (scripts disabled) at 1440×900 and 360×800: reviews the splash in place before React replaces it.
- Not tested: physical mobile devices, Firefox, Safari, and a live very slow network (the session delay was simulated). There are no frontend DOM unit tests for the loader.

## Known limits

- The full-page loader has no minimum display time, so a fast session check may show it only briefly. This avoids adding artificial delay.
- The loader is presentational only; retry handling after a failed check remains in `BootError`.
- The previous compact `FullPageLoader` variant is kept for compatibility but is not used by the current routes.
