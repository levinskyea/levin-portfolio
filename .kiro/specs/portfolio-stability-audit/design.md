# Design Document

## Overview

This design resolves the 17 defects captured in `bugfix.md`. The work splits into six areas: routing/navigation correctness, SEO/metadata, the contact form, dependency/security hygiene, accessibility, and responsive/content polish. The guiding constraint is the smallest safe change in each area while preserving the existing UI/UX and the path-style section URL model the owner chose.

`npm run lint`, `tsc --noEmit`, and `npm run build` already pass, so these are runtime and correctness defects, not build failures.

### Key decisions

- **Single source of truth for sections.** `SECTIONS` in `use-active-section.ts` lists the six section ids. The navbar, the home-page deep-link effect, the `next.config.js` rewrites, and the hydration-safe active-state logic derive from this one list, removing the drift that lets `/etl-demo` mean two different things.
- **Delete the standalone `/etl-demo` route.** `/etl-demo` becomes a rewrite alias of `/` (owner decision, clause 2.1). The reusable `EtlDemo` component stays; only `src/app/etl-demo/page.tsx` is removed.
- **Active nav state is scroll-driven, not path-driven.** The navbar stops reading `usePathname()` to compute the active item on the home page, eliminating the hydration mismatch and the "section path treated as non-home" bug.
- **Strict dynamic params.** `/projects/[slug]` sets `dynamicParams = false` so unknown slugs (including case variants) 404 at the routing layer instead of soft-404 rendering.
- **Metadata centralization.** `metadataBase` and canonical URLs live in `layout.tsx` (home/aliases) and `generateMetadata` (project pages). The sitemap derives project URLs from `src/lib/data.ts`.
- **No backend for contact.** Submit builds a `mailto:` link; confirmation copy reflects that.

## Glossary

- **Section alias:** a path like `/skills` or `/etl-demo` that `next.config.js` rewrites to `/`; it is the home page scrolled to a section, not a distinct page.
- **Soft 404:** an HTTP 200 response whose body is the not-found UI. Search engines may index it. The target behavior is a real HTTP 404.
- **`SECTIONS`:** the canonical ordered list of section ids in `use-active-section.ts` (`projects`, `dashboard`, `skills`, `experience`, `contact`, `etl-demo`).
- **`dynamicParams`:** the App Router route segment config that, when `false`, restricts a dynamic route to only the params returned by `generateStaticParams`.
- **Canonical URL:** the `<link rel="canonical">` / metadata `alternates.canonical` value that tells crawlers which URL is authoritative for a page.

## Bug Details

The portfolio is a client-rendered home page composed of observed sections, a set of server rewrites that map section paths to `/`, a statically generated `/projects/[slug]` route, and App Router SEO files. The defects cluster as follows.

**Routing & navigation (1.1–1.4):** `/etl-demo` exists both as a real app route (`src/app/etl-demo/page.tsx`) and as a rewrite target, so the filesystem route wins on reload/share and shows a different page than the in-page section. The navbar computes `pathname !== "/"` to decide home vs. not-home, but scrolling rewrites the URL to a section path, so later nav clicks wrongly route through `router.push`. The navbar also derives the active item from `usePathname()`, which the server cannot know, causing a hydration mismatch. The IntersectionObservers live in a hook hosted by the never-unmounting navbar, so they are not re-attached when the home page is reached via client navigation.

**SEO (1.5–1.7):** the sitemap lists section aliases (duplicate content) and hardcodes project URLs; no `metadataBase` or canonical tags are set; unknown project slugs (including case variants) were observed returning a soft 404.

**Contact (1.8–1.9):** the form fakes success and the displayed email disagrees with the footer.

**Security/deps (1.10):** `next@14.2.5` has critical advisories; Image Optimization `remotePatterns` is configured but `next/image` is unused.

**A11y/content/polish (1.11–1.17):** empty `<h1>` text, missing nav ARIA, suspected dashboard tab overflow at small widths, a tagline typo, an unencoded space in the resume href, duplicated/oversized icon declarations plus an unused `favicon.png`, and a theme toggle that reads `theme` instead of `resolvedTheme`.

## Hypothesized Root Cause

- **1.1:** App Router filesystem routes take precedence over `rewrites`, so `/etl-demo/page.tsx` shadows the `/etl-demo → /` rewrite.
- **1.2:** home detection uses exact `pathname === "/"`, but section scrolling calls `history.pushState("/{section}")`, so the path no longer equals `/`.
- **1.3:** active item is derived from `usePathname()` on the client while the server renders no active item, so the hydrated class differs.
- **1.4:** the observer-registering effect runs once when its host (the navbar) mounts; the navbar persists across client navigations, so observers are never re-attached for a freshly mounted home page.
- **1.5/1.6:** the sitemap and metadata were authored manually and never wired to the data source or given canonical/`metadataBase` values.
- **1.7:** `/projects/[slug]` allows on-demand rendering of params outside `generateStaticParams` (default `dynamicParams = true`), so unknown slugs render the not-found body with a 200 on first hit.
- **1.8:** `handleSubmit` only sets local `sent` state; there is no transport.
- **1.9:** the address was hardcoded inconsistently across components.
- **1.10:** the pinned Next.js version predates the security patches; the image config is leftover scaffolding.
- **1.11:** the hero `<h1>` contains only the `Typewriter`, which starts from an empty string, so server HTML has no heading text.
- **1.12:** ARIA attributes were never added to the toggle/menu/active item.
- **1.13:** three `whitespace-nowrap` triggers in a `w-full` `TabsList` exceed the viewport at ≤375px (to confirm in-browser).
- **1.14/1.15:** content/encoding typos.
- **1.16:** both the `metadata.icons` block and the `icon.png`/`apple-icon.png` file conventions emit links; `src/app/favicon.png` is unreferenced.
- **1.17:** the toggle reads `theme` (which can be `"system"`) instead of `resolvedTheme`.

## Expected Behavior

The target behavior is defined by clauses 2.1–2.17 in `bugfix.md` and summarized by area:

- `/etl-demo` and the other section paths serve the home page and scroll to the section; only real pages (home, project pages) exist as routes (2.1).
- Nav clicks on `/` or any section alias scroll in place; nav clicks on project/404 pages route home and scroll (2.2, 3.2).
- The navbar active item is scroll-driven, so server and client markup match (2.3) and observers attach whenever the home page mounts (2.4).
- The sitemap lists only the home URL and per-project URLs from data; every page emits a canonical URL and `metadataBase` is set (2.5, 2.6).
- Unknown slugs, including case variants, return HTTP 404 and the not-found page (2.7).
- The contact form opens a prefilled `mailto:` to `levinskyebenatiro@gmail.com` and says the mail app was opened; all contact details use that address (2.8, 2.9).
- `next`/`eslint-config-next` are pinned to `15.5.29` and `react`/`react-dom` to `19.2.9`, with no critical audit findings and no Image Optimization config (2.10).
- The hero `<h1>` exposes the real name while the typewriter stays decorative (2.11); nav exposes `aria-expanded`/`aria-controls`/`aria-current` (2.12); the dashboard tabs do not cause page overflow at ≥320px (2.13).
- Tagline fixed (2.14), resume href encoded (2.15), icons come only from file conventions with the unused favicon removed (2.16), theme toggle uses `resolvedTheme` (2.17).

All unchanged-behavior clauses (3.1–3.15) must still hold.

## Fix Implementation

### Architecture

```mermaid
flowchart TD
  subgraph Routing
    A["next.config.js rewrites\n(section list)"] --> B["/ (home, client)"]
    A -. "/etl-demo, /skills, ..." .-> B
    C["/projects/[slug]\ndynamicParams=false"] --> D{slug in data?}
    D -- yes --> E[Project page 200]
    D -- no --> F[notFound 404]
  end
  subgraph HomeState
    B --> G[useActiveSection\nIntersectionObservers]
    G --> H[Navbar active item\nscroll-driven]
    B --> I[deep-link scroll effect]
  end
  subgraph SEO
    J[layout metadata\nmetadataBase + canonical]
    K[sitemap.ts\nhome + projects from data]
  end
```

### Shared section source — `src/hooks/use-active-section.ts`

Keep `SectionId`/`SECTIONS` as canonical. Lift `activeSection` state into `ScrollContext` (which already wraps both the navbar and the home page in `layout.tsx`) so the home page can own the observers while the navbar consumes the active value. Expose an `observeSections()` registration the home page calls in an effect, so observers attach on every home-page mount (fixes 1.4) and detach on unmount. `scrollToSection`/`scrollToTop`/browser back-forward handling are preserved (3.1, 3.4).

### Navbar — `src/components/navbar.tsx`

- Add `isHomePath(pathname)`: true when `pathname === "/"` or the stripped path is in `SECTIONS`. Use it in `handleNavClick`/`handleLogoClick` so section paths count as home (2.2).
- Derive the active item only from `activeSection`; never from `usePathname()` (2.3). Initial value is `null` on server and client, so markup matches.
- Add `aria-expanded={menuOpen}` and `aria-controls="mobile-menu"` to the toggle; `id="mobile-menu"` on the menu; `aria-current="location"` on the active button (desktop + mobile) (2.12).
- Use `resolvedTheme` for the icon and the next theme (2.17).

### Home page — `src/app/page.tsx`

Call `observeSections()` on mount. Keep the pending-section effect (`ScrollContext`) and the initial path-based deep-link effect, both sourced from `SECTIONS` (3.3).

### Remove `src/app/etl-demo/page.tsx`

Delete the file so `/etl-demo` falls through to the rewrite → `/` (2.1). The `EtlDemo` section component and its Run/Reset behavior are untouched (3.11).

### next.config.js

Keep the section→`/` rewrites but keep the list in sync with `SECTIONS` (guarded by a drift test, below). Remove `images.remotePatterns` since `next/image` is unused (2.10).

### Project pages — `src/app/projects/[slug]/page.tsx`

Add `export const dynamicParams = false;` so only generated (lowercase) slugs resolve; unknown slugs and case variants 404 (2.7, 3.6, 3.7). Add `alternates: { canonical: \`/projects/${slug}\` }`in`generateMetadata` (2.6).

### SEO — `layout.tsx`, `sitemap.ts`

- `layout.tsx`: add `metadataBase: new URL("https://www.levinskye.com")` and `alternates: { canonical: "/" }`. Drop the `metadata.icons` block; rely on `icon.png`/`apple-icon.png` file conventions. Remove unused `src/app/favicon.png` (2.6, 2.16).
- `sitemap.ts`: return the home URL plus `projects.map(p => \`${BASE_URL}/projects/${p.slug}\`)`; drop section aliases (2.5).

### Contact — `src/components/contact.tsx`

On valid submit, build `mailto:levinskyebenatiro@gmail.com` with `encodeURIComponent` subject (`Portfolio contact from {name}`) and body (name, email, message), then set `window.location.href`. Keep native `required`/`type="email"` validation (3.12). Update success copy to say the email app was opened (2.8). Fix the displayed address to `levinskyebenatiro@gmail.com` (2.9).

### Hero — `src/components/hero.tsx`, `src/components/typewriter.tsx`

Put an `sr-only` text node "Levin Skye Aligway" inside the `<h1>` and mark the animated `Typewriter` output `aria-hidden="true"` (2.11). Fix the tagline to "I build data-driven systems and scalable applications." (2.14). Encode the resume href to `/Levin%20Skye_Aligway_Resume.pdf` (2.15).

### Dashboard — `src/components/dashboard.tsx`

Make `TabsList` scroll/wrap within its own container at small widths (e.g. `overflow-x-auto max-w-full`) without changing the desktop look; confirm the overflow in devtools before finalizing the class (2.13, 1.13).

### Dependencies — `package.json`

Pin `next` and `eslint-config-next` to `15.5.29`, the lowest release outside every Next advisory range (some reach `<=15.5.28`); `14.2.35` still had critical advisories. Next 15 requires React 19, so pin `react`/`react-dom` to `19.2.9`, `@types/react` to `19.2.18`, `@types/react-dom` to `19.2.7`, and `next-themes` to `0.4.6` (0.3.x peers stop at React 18). The other UI deps (Radix, lucide-react, recharts, framer-motion) already allow React 19 and stay as they are. ESLint stays on 8 (`eslint-config-next@15.5.29` peers `^8 || ^9`).

Source changes for Next 15:

- `src/app/projects/[slug]/page.tsx`: `params` is a `Promise`; the page and `generateMetadata` are `async` and `await params`. `dynamicParams = false`, `generateStaticParams`, and the canonical `alternates` are unchanged.
- `src/components/theme-provider.tsx`: import `ThemeProviderProps` from `next-themes` (the `dist/types` path is gone in 0.4).
- `tsconfig.json`: `target: "ES2017"`, added by Next 15.

No `cookies()`, `headers()`, or `searchParams` are used. Reinstall; re-run `npm audit`, lint, build, and tests (2.10, 3.15).

## Testing Strategy

Most defects are UI rendering, routing config, metadata, and side effects, so the primary strategy is targeted HTTP/integration verification against `next start` plus a few unit tests for pure logic. Property-based testing is not a fit for the rendering/config/SEO clauses and is omitted there; the one justified property is the `mailto` encoding round trip.

Framework: add **Vitest** (`vitest run`, no watch) for pure-helper unit tests, and reuse the existing `curl`/HTTP probing pattern against `next start` for route/SEO assertions. No heavy E2E tooling is introduced.

Bugfix ordering per area: write an exploration test that fails on unfixed code → add preservation checks that pass on unfixed code → implement the fix → run regression/integration.

Unit tests (pure logic):

- `isHomePath(pathname)` truth table over `/`, each alias, `/projects/salmon`, unknown paths.
- `buildMailto(name, email, message)` round trip (the property below).
- Section-list drift guard: `next.config.js` rewrite list equals `SECTIONS`.

Integration (HTTP against `next start`):

- `/etl-demo` → 200 serving the home document (hero marker), not the old standalone heading.
- `/projects/salmon`, `/projects/scallop` → 200 with correct `<title>`.
- `/projects/random-page`, `/projects/Scallop`, `/project/salmon` → 404 on first request (soft-404 guard).
- `/projects/salmon/` → 308 to `/projects/salmon`.
- `sitemap.xml` has the home + both project URLs and no section aliases.
- Canonical link present on every page; `/` for home/aliases, `/projects/{slug}` for projects.
- Home `<h1>` contains literal "Levin Skye Aligway"; resume href is percent-encoded and resolves 200.

Accessibility: assert `aria-expanded`/`aria-controls`/`aria-current` in served HTML; manual keyboard pass plus a Lighthouse/axe run targeting ≥95. Full WCAG conformance needs manual AT testing and expert review and cannot be fully automated.

Responsive: devtools verification at 320/375/768/1024/1440px that no page-level horizontal scroll exists, focused on the dashboard tabs.

Regression: `npm run lint` and `npm run build` pass (3.15); section deep links still 200 and render home (3.3); `robots.txt` still allows `/` and references the sitemap (3.9); external links keep `rel="noopener noreferrer"` (3.10); ETL Run/Reset output unchanged (3.11); theme toggle still switches dark/light, default dark (3.13).

## Correctness Properties

One property-style check is justified; the remaining behaviors are covered by example and integration tests above.

### Property 1: mailto round trip

For all strings `name`, `email`, and `message`, parsing the generated `mailto:` URL and decoding its `subject`/`body` query parameters recovers values that contain `name`, `email`, and `message` verbatim, and the target address is always `levinskyebenatiro@gmail.com`.

**Validates: Requirements 2.8, 2.9**
