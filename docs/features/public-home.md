# Feature: Public CropVeda AI home

## Purpose

Introduce CropVeda AI to signed-out farmers and field advisers before asking them to sign in. The home page presents CropVeda AI as a field-note editorial overview of the existing tools and gives direct paths to sign in or create an account.

## How it works

- A signed-out visit to `/` renders the public landing page. It renders immediately while the session check is still running, so a fresh visitor never waits on the loading screen before seeing the page.
- The page follows the structure of the supplied `cropveda_landing_page.html` reference, rebuilt with React, React Router and local assets only (no CDN scripts, fonts or inline event handlers, so the strict CSP stays unchanged):
  1. **Sticky navigation** — translucent blurred parchment bar with the brand mark, section anchors (`What it does`, `How it works`), **Sign in** → `/login` and **Create account** → `/signup`. On ≤ 900 px the centre anchors collapse; below 360 px the nav sign-in link hides so the bar never overflows 320 px (sign-in remains in the hero and footer).
  2. **Hero** — badge pill, Fraunces headline with a true italic accent word (“below”, using the Fraunces full-italic variable cut), lede, **Get started** → `/signup` and **See what you can do** → `#what-it-does`, a sign-in line, an “01” micro-note, and a field-note visual on the right: a 4:3 inline SVG landscape (sun, four field layers, sprouts, furrows, soil marks), a rotating circular-text **Read the ground** stamp whose centre label stays fixed, a floating “Soil to season” pill, and a footer line with a sprout badge.
  3. **What it does** (`#what-it-does`) — seven feature cards in a bento grid: 01 Read your soil (wide, with three chips), 02 Match crops to your field, 03 Plan crop nutrition, 04 Check a crop leaf (wide), 05 Plan around the weather, 06 Follow Mandi Bhav, 07 Keep your field history. Each card is fully clickable via its action link (all go to `/login`, history goes to `/signup`) with an explicit `aria-label`.
  4. **How it works** (`#how-it-works`) — three numbered steps (Start with a soil photo, Add your field readings, Keep the record) joined by a dashed connector line on desktop.
  5. **Closing CTA** — dark forest rounded card with the `HorizonArt` motif and ambient rings: ochre **Create account** → `/signup` and ghost **Sign in instead** → `/login`.
  6. **Footer** — brand mark, tagline and account links.
- **Motion** is CSS-only plus small effects:
  - Hero entrance: card rise, stamp pop, scene layers rise in sequence; stamp ring spins (pauses on hover); scene pill floats gently.
  - Pointer parallax: on fine-pointer devices, moving over the hero visual shifts the SVG layers at different depths through `--px`/`--py` CSS variables; leaving the visual eases it back. Disabled for coarse pointers and reduced motion.
  - Scroll reveal: below-the-fold headings, cards and steps fade/lift in via `IntersectionObserver`; the timeline connector draws left to right. Reveals clean themselves up after playing so the page is static afterwards, and are skipped when `IntersectionObserver` is missing.
  - `prefers-reduced-motion: reduce` disables all landing animations/transitions, reveals and parallax, and restores instant anchor scrolling. Print styles force revealed content visible and unstick the nav.
- **Accessibility**: skip link to `#landing-main`, single `<h1>`, decorative stamp/scene/icons marked `aria-hidden`, visible focus rings (feature cards draw the ring around the whole card when their link is focused), and descriptive link labels for feature actions.
- **Auth routes**: **Sign in** opens `/login`; **Create account** opens `/signup`, which starts the existing registration form in create-account mode. Account pages use the app's fonts and colors, and `.auth-brand` now overrides the sidebar's cream brand colors so the brand name is readable on the light card. A signed-in visit to `/` still renders the authenticated field-desk overview.

## Files involved

| File | Role |
|---|---|
| `web/src/pages/LandingPage.jsx` | Public home: nav, hero + `FieldScene`/`FieldStamp`, feature bento, steps, CTA and footer; scroll-reveal and pointer-parallax hooks |
| `web/src/styles/landing.css` | All landing styles scoped under `.landing`, with responsive rules (1020 / 900 / 820 / 720 / 640 / 420 / 359 px), reduced-motion and print overrides |
| `web/src/main.jsx` | Imports `@fontsource-variable/fraunces/full-italic.css` so the hero italic accent uses real italic glyphs |
| `web/src/components/Logo.jsx` | `LogoMark` used in nav and footer |
| `web/src/components/HorizonArt.jsx` | Horizon motif inside the closing CTA card |
| `web/src/pages/LoginPage.jsx` | Sign-in and registration form |
| `web/src/App.jsx` | Public and authenticated route selection |
| `web/src/styles/shell.css` | Account form styling and `.auth-brand` color overrides |

## How to use

- Open `/` to view the public overview.
- Use **What it does** / **How it works** (or **See what you can do**) to jump to sections.
- Select **Sign in** to open `/login`.
- Select **Create account** or **Get started** to open `/signup`.
- Select any feature card’s action link to open `/login` (history: `/signup`).

## Configuration

No additional environment variables or database fields are required. Google sign-in remains governed by the existing `GOOGLE_CLIENT_ID` and authorized-origin configuration.

## Errors and edge cases

- The landing page remains visible if the session check is unavailable or still pending. Account submission still requires the API to be reachable.
- Protected app routes retain their existing sign-in redirect.
- The existing sign-in/registration form reports validation and API errors inline.
- Without JavaScript the page is not server-rendered (SPA), same as before; once React mounts, content is visible even if `IntersectionObserver` is unavailable.

## Tests

- `npm run lint`
- `npm run build`
- Headless Chrome CDP against the production build (`web/dist`, static server with a stub signed-out `/api/auth/session`):
  - Viewports 1440×900, 768×1024, 360×800 and 320×700: zero horizontal overflow (320 px fixed by hiding the nav sign-in link below 360 px), all scroll reveals fire after a full scroll, timeline connector drawn, stamp clears the card kicker, fonts loaded, no console errors or exceptions.
  - Progressive scroll + full-page screenshots reviewed for desktop and mobile; section screenshots reviewed for desktop, tablet and mobile.
  - Pointer parallax updates `--px`/`--py` and settles on pointer leave at 1440×900.
  - Keyboard: first 11 Tab stops are the skip link, brand, nav links, auth links, hero buttons and the first feature links; every stop shows a visible 2 px outline (feature links outline the whole card), all in view.
  - `prefers-reduced-motion: reduce`: no hidden reveal content, stamp/card/scene animations set to `none`.
  - Anchor navigation (`What it does`) lands the section below the sticky nav with `#what-it-does` in the URL.
  - `/login` brand lockup renders `rgb(23, 48, 31)` on the light card after the `.auth-brand` override.

Full authentication integration tests use the configured PostgreSQL test database. Responsive checks were done in headless Chrome only (no Firefox/Safari pass).

## Known limits

- Feature links require account access and currently open `/login` (history opens `/signup`); there is no product tour or demo sandbox.
- Fonts are self-hosted via `@fontsource-variable`; adding the Fraunces italic subset adds woff2 assets for all unicode-range subsets, but browsers download only the Latin subset actually used.
- Password reset and email verification are not added by this landing-page change.
- Signed-in users do not see the landing page at `/`; there is no separate “About” route.
