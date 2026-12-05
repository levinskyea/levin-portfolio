# Implementation Plan

## Overview

These tasks fix the 17 defects in `bugfix.md` following the bugfix order: first stand up a test harness, then write exploration tests that fail on the current (buggy) code, then write preservation tests that pass on the current code, then implement the fixes, and finally run full regression and verification. Tasks run as a linear sequence.

## Tasks

- [x] 1. Set up Vitest and the HTTP route-check harness
  - Add Vitest as a dev dependency and a `test` script (`vitest run`) plus a `test:routes` script that probes `next start`.
  - Create a `tests/` folder with a config that resolves the `@/` path alias.
  - Add a reusable route-probe helper that targets `next start` and asserts HTTP status, redirect target, and HTML substrings.
  - _Requirements: 3.15_

- [x] 2. Write failing exploration tests for the bugs (run against unfixed code)
  - [x] 2.1 Route/SEO exploration checks
    - Assert `/etl-demo` serves the home document (hero marker) and not the standalone ETL page heading.
    - Assert `/projects/Scallop`, `/projects/random-page`, `/project/salmon` return 404 on first request.
    - Assert `sitemap.xml` excludes section aliases and includes both project URLs derived from data.
    - Assert every page emits a canonical link (`/` for home/aliases, `/projects/{slug}` for projects).
    - Assert the home `<h1>` contains literal text "Levin Skye Aligway" and the resume href is percent-encoded.
    - Confirm these fail on current code, then record status.
    - _Requirements: 1.1, 1.5, 1.6, 1.7, 1.11, 1.15_
  - [x] 2.2 Pure-logic exploration checks
    - Add `isHomePath` unit test (expects section aliases to count as home) — fails until the helper exists.
    - Add the `buildMailto` round-trip test — fails until the helper exists.
    - Add the section-list drift test comparing `next.config.js` rewrites to `SECTIONS`.
    - _Requirements: 1.2, 1.8_

- [x] 3. Write preservation tests that pass on unfixed code
  - Assert `/projects/salmon` and `/projects/scallop` return 200 with correct titles.
  - Assert `/projects/salmon/` → 308 to `/projects/salmon`.
  - Assert section deep links `/projects`,`/experience`,`/skills`,`/dashboard`,`/contact` return 200 and render the home document.
  - Assert `robots.txt` allows `/` and references the sitemap.
  - Assert external links keep `rel="noopener noreferrer"`.
  - Confirm all pass on current code, then record status.
  - _Requirements: 3.3, 3.6, 3.8, 3.9, 3.10_

- [x] 4. Fix routing and navigation state
  - [x] 4.1 Delete the standalone ETL route
    - Remove `src/app/etl-demo/page.tsx` so `/etl-demo` falls through to the rewrite.
    - _Requirements: 2.1_
  - [x] 4.2 Lift active-section state into ScrollContext and own observers on the home page
    - Move `activeSection` into `src/context/scroll-context.tsx`.
    - Refactor `src/hooks/use-active-section.ts` to read/write that state and expose `observeSections()`; call it from `src/app/page.tsx` on mount so observers re-attach after client navigation.
    - Preserve `scrollToSection`, `scrollToTop`, pushState URLs, and back/forward handling.
    - _Requirements: 2.3, 2.4, 3.1, 3.4_
  - [x] 4.3 Add home-path detection and scroll-driven active state in the navbar
    - Add `isHomePath(pathname)` and use it in `handleNavClick`/`handleLogoClick`.
    - Derive the active item from `activeSection` only; stop using `usePathname()` for active state.
    - _Requirements: 2.2, 2.3, 3.2, 3.5_
  - [x] 4.4 Keep the rewrite list aligned with SECTIONS
    - Ensure the `next.config.js` section list matches `SECTIONS` so the drift test passes.
    - _Requirements: 2.1, 3.3_

- [x] 5. Fix dynamic project route handling
  - Add `export const dynamicParams = false;` to `src/app/projects/[slug]/page.tsx`.
  - Verify unknown slugs and case variants now 404 and valid slugs still render.
  - _Requirements: 2.7, 3.6, 3.7_

- [x] 6. Fix SEO metadata and sitemap
  - [x] 6.1 Centralize metadata in the layout
    - Add `metadataBase` and `alternates.canonical: "/"` in `src/app/layout.tsx`.
    - Remove the `metadata.icons` block; rely on `icon.png`/`apple-icon.png` conventions.
    - Delete the unused `src/app/favicon.png`.
    - _Requirements: 2.6, 2.16_
  - [x] 6.2 Add per-project canonical metadata
    - Add `alternates.canonical: \`/projects/${slug}\``in`generateMetadata`.
    - _Requirements: 2.6_
  - [x] 6.3 Derive the sitemap from data
    - Rewrite `src/app/sitemap.ts` to return the home URL plus one URL per project from `src/lib/data.ts`, dropping section aliases.
    - _Requirements: 2.5_

- [x] 7. Fix the contact form
  - Add a `buildMailto(name, email, message)` helper and submit via `mailto:levinskyebenatiro@gmail.com` with encoded subject/body.
  - Update the success copy to say the email app was opened; keep native validation.
  - Fix the displayed contact email to `levinskyebenatiro@gmail.com`.
  - _Requirements: 2.8, 2.9, 3.12_

- [x] 8. Fix hero accessibility and content
  - Add an `sr-only` "Levin Skye Aligway" text node inside the `<h1>` and mark the `Typewriter` output `aria-hidden="true"`.
  - Fix the tagline to "I build data-driven systems and scalable applications."
  - Encode the resume href to `/Levin%20Skye_Aligway_Resume.pdf`.
  - _Requirements: 2.11, 2.14, 2.15_

- [x] 9. Fix navbar accessibility and theme toggle
  - Add `aria-expanded`/`aria-controls` to the mobile toggle, `id="mobile-menu"` to the menu, and `aria-current="location"` to the active item.
  - Use `resolvedTheme` for the toggle icon and the next theme value.
  - _Requirements: 2.12, 2.17, 3.13_

- [x] 10. Fix dashboard tab overflow
  - Verify the overflow at 320/375px in devtools, then make `TabsList` scroll/wrap within its container without changing the desktop look.
  - _Requirements: 2.13_

- [ ] 11. Upgrade Next.js and remove dead image config
  - Pin `next` and `eslint-config-next` to `14.2.35` in `package.json` and reinstall.
  - Remove `images.remotePatterns` from `next.config.js`.
  - Re-run `npm audit` and confirm no critical findings remain.
  - _Requirements: 2.10_
  - Status: pin and config removal done; `images.unoptimized: true` added so `/_next/image` returns 404. BLOCKED on the audit criterion: `next@14.2.35` still reports critical advisories (Image Optimization RCE, Windows-hosted RCE) whose fixes start at 15.5.24+. Clearing them needs an owner decision on a major upgrade.

- [ ] 12. Checkpoint — run full verification and the property test
  - Status: lint, build, unit (18, incl. 200-run property), and route (29) suites pass (route suite run on Linux, see Notes). Headless-Chrome checks of nav, observers, ARIA, theme, and mailto pass, and layout shows no overflow at all 5 widths. Lighthouse/axe and a manual AT pass are still open.
  - Run `npm run lint` and `npm run build` (must pass).
  - Run the `buildMailto` round-trip property test with at least 100 generated iterations.
  - Run the unit, exploration (now passing), and preservation suites.
  - Run the HTTP route/SEO checks against `next start`.
  - Do a manual pass at 320/375/768/1024/1440px and a Lighthouse/axe accessibility run (target ≥95), noting that full WCAG conformance needs manual AT review.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15_

## Notes

- Tasks run top to bottom. Tasks 2 and 3 establish the failing/passing baselines before any fix lands, which is what makes the regression signal trustworthy.
- Task 4.3 depends on 4.2 (shared active-section state must exist first); 4.4 pairs with the drift test from 2.2.
- The property test in task 12 maps one-to-one to "Property 1: mailto round trip" in the design.
- Task 10 requires a quick in-browser confirmation (clause 1.13 was flagged as suspected) before the exact Tailwind class is chosen.
- Accessibility and responsiveness verification is partly manual; automated checks cannot fully certify WCAG conformance.
- `npm run test:routes` needs a production build and will fail the `/projects/Scallop` and `/projects/scallop` checks on Windows. `next start` resolves prerendered files case-insensitively on NTFS, so `Scallop` serves the scallop page. On the unfixed code, it also overwrote `scallop.html` with the not-found page. Run the route suite on Linux (CI or Docker), which matches production hosting.
