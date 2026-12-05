# Design

This document records the design decisions behind the portfolio site. Most of them come from the stability audit (`.kiro/specs/portfolio-stability-audit/`). For what the site must do, see [requirements.md](requirements.md). For how the code is organized, built, and deployed, see [architecture.md](architecture.md).

The guiding rule for every decision below: make the smallest safe change and keep the existing UI and the path-style section URLs (`/skills`, `/etl-demo`, ...).

## Sections and routing

### Section paths are rewrites, not pages

- **Decision:** each home-page section has a path alias (`/projects`, `/dashboard`, `/skills`, `/experience`, `/contact`, `/etl-demo`) that the server rewrites to `/`. The home page then scrolls to the section named in the URL. There is no standalone page for any section.
- **Where:** `rewrites()` in `next.config.js`; the deep-link scroll effect in `src/app/page.tsx`.
- **Why:** App Router filesystem routes take precedence over rewrites. A real `src/app/etl-demo/page.tsx` used to shadow the `/etl-demo` rewrite, so a reload or shared link showed a different page than the in-page section. That route was deleted. The reusable `EtlDemo` component is unchanged.

### One section list, guarded against drift

- **Decision:** `SECTIONS` in `src/lib/sections.ts` is the single list of section ids. The navbar, the home page, the scroll observers, and `isHomePath` all read it. `next.config.js` is plain CommonJS and cannot import TypeScript, so it keeps its own copy.
- **Where:** `src/lib/sections.ts`; `tests/unit/sections.test.ts` loads `next.config.js` and asserts its rewrite sources equal `SECTIONS` and all point to `/`.
- **Why:** the old drift is what let `/etl-demo` mean two things. Adding or renaming a section without updating both lists now fails `npm test`.

### Home detection with `isHomePath`

- **Decision:** `isHomePath(pathname)` returns true for `/` and for every section alias, and false for everything else (including `/Skills` and `/projects/salmon`).
- **Where:** `src/lib/sections.ts`; used by `handleNavClick` and `handleLogoClick` in `src/components/navbar.tsx`.
- **Why:** scrolling rewrites the URL to `/{section}` with `history.pushState`/`replaceState`. The old check `pathname === "/"` then treated the home page as another page and sent later nav clicks through `router.push`. Now nav clicks on `/` or any alias scroll in place. On project and 404 pages, the navbar calls `requestScroll(id)` and routes to `/`, and the home page scrolls once the section exists.

## Navigation state

### Active section lives in `ScrollContext`

- **Decision:** `activeSection`, `scrollToSection`, `scrollToTop`, back/forward handling, and an `observeSections()` registration live in `ScrollProvider`. The home page owns the IntersectionObservers. The navbar only reads `activeSection`.
- **Where:** `src/context/scroll-context.tsx` (state and observers); `src/hooks/use-active-section.ts` (thin `useActiveSection()` wrapper plus re-exports from `src/lib/sections.ts`); `src/app/page.tsx` calls `useEffect(() => observeSections(), [observeSections])`.
- **Why:** the observers used to be registered by a hook hosted in the navbar. The navbar never unmounts, so after client navigation back to `/` the new section elements were never observed. Registering from the home page attaches observers on every home mount and disconnects them (and clears `activeSection`) on unmount. `ScrollProvider` wraps both the navbar and page content in `src/app/layout.tsx`, so both see the same value.
- **Detail:** during a programmatic scroll, a lock (`isProgrammatic`, released on `scrollend` or a 2.5 s fallback) lets only the target section update the active state, so neighbouring sections cannot steal it mid-scroll.

### Active nav item is scroll-driven

- **Decision:** the navbar marks an item active only when `activeSection === id`. It never derives the active item from `usePathname()`. The active button gets `aria-current="location"` on desktop and mobile.
- **Where:** `isActive()` in `src/components/navbar.tsx`.
- **Why:** the server cannot know the scroll position, so path-derived active state produced a hydration mismatch. `activeSection` starts as `null` on both server and client, so the markup matches.

### Accessible mobile menu

- **Decision:** the menu toggle exposes `aria-expanded` and `aria-controls="mobile-menu"`. The menu container is always in the DOM with `id="mobile-menu"` and uses `hidden` when closed.
- **Where:** `src/components/navbar.tsx`.
- **Why:** `aria-controls` must point to an element that exists, so the menu is hidden rather than unmounted.

### Theme toggle uses `resolvedTheme`

- **Decision:** the toggle icon and the next theme come from `resolvedTheme`, not `theme`. The button renders only after mount.
- **Where:** `src/components/navbar.tsx`; `ThemeProvider` in `src/app/layout.tsx` (`defaultTheme="dark"`, `enableSystem`).
- **Why:** with system preference enabled, `theme` can be `"system"`, which made the icon and the toggle direction wrong. `resolvedTheme` is always `"dark"` or `"light"`. Rendering after mount avoids a theme-dependent hydration mismatch.

## Project routes

### `dynamicParams = false`

- **Decision:** `/projects/[slug]` exports `dynamicParams = false`, so only slugs returned by `generateStaticParams` (from `projects` in `src/lib/data.ts`) resolve. The page still calls `notFound()` as a guard.
- **Where:** `src/app/projects/[slug]/page.tsx`.
- **Why:** with the default (`true`), unknown slugs and case variants such as `/projects/Scallop` rendered the not-found UI with HTTP 200 (a soft 404) that crawlers could index. They now return a real 404. `tests/routes/exploration.test.ts` checks this on the first request.

## SEO

### Canonical metadata

- **Decision:** the root layout sets `metadataBase: new URL(SITE_URL)` and `alternates: { canonical: "/" }`. Project pages override the canonical in `generateMetadata` with `/projects/${project.slug}`.
- **Where:** `src/app/layout.tsx`, `src/app/projects/[slug]/page.tsx`, `SITE_URL` in `src/lib/site.ts`.
- **Why:** the home page and its six section aliases serve the same document. One canonical URL (`/`) tells search engines they are a single page. `metadataBase` lets relative canonical values resolve to absolute URLs. The canonical uses the data slug, not the request param, so it is always the lowercase form.

### Icons from file conventions only

- **Decision:** icons come from `src/app/icon.png` and `src/app/apple-icon.png`. There is no `metadata.icons` block, and the unused `src/app/favicon.png` was removed.
- **Where:** `src/app/`.
- **Why:** declaring icons in both places emitted duplicate `<link>` tags.

### Data-driven sitemap

- **Decision:** the sitemap lists the home URL plus one URL per project, built from `projects` in `src/lib/data.ts`. Section aliases are omitted.
- **Where:** `src/app/sitemap.ts`.
- **Why:** listing aliases advertised duplicate content, and hardcoded project URLs could fall out of sync with the data. Adding a project to `data.ts` now updates the static params, the canonical URL, and the sitemap together.

## Contact

### `mailto` hand-off, no backend

- **Decision:** on a valid submit, the form builds a `mailto:` URL with `buildMailto(name, email, message)` and assigns it to `window.location.href`. The success panel says the email app should now be open and offers the address as a direct link.
- **Where:** `src/lib/contact.ts` (`CONTACT_EMAIL`, `buildMailto`); `src/components/contact.tsx`.
- **Why:** the form used to show a fake success message with no transport. A `mailto:` hand-off is honest and needs no server, API keys, or spam handling. Subject and body are encoded with `encodeURIComponent`, and line breaks use CRLF per RFC 6068. Native `required` and `type="email"` validation still runs before submit.
- **Single address:** `CONTACT_EMAIL` is the one source for the contact address, which fixed the mismatch between components.
- **Tests:** `tests/unit/mailto.test.ts` includes a property-based round trip: decoding the subject and body recovers name, email, and message verbatim for arbitrary input, and the recipient is always `CONTACT_EMAIL`.

## Content and layout

### Hero heading and resume link

- **Decision:** the hero `<h1>` contains an `sr-only` span with "Levin Skye Aligway". The animated `Typewriter` sits in an `aria-hidden="true"` wrapper. The resume link is `/Levin%20Skye_Aligway_Resume.pdf`.
- **Where:** `src/components/hero.tsx`.
- **Why:** the typewriter starts from an empty string, so the server HTML had an empty heading for crawlers and screen readers. The animation is now decorative. The file name contains a space, so the href is percent-encoded to be a valid URL.

### Responsive dashboard tabs

- **Decision:** below the `sm` breakpoint, the `TabsList` is a full-width three-column grid with wrapping labels. From `sm` up it keeps the original single-row inline list.
- **Where:** `TabsList` and `TabsTrigger` classes in `src/components/dashboard.tsx` (`grid h-auto w-full grid-cols-3 sm:inline-flex sm:h-10 sm:w-auto`, `whitespace-normal sm:whitespace-nowrap`).
- **Why:** three `whitespace-nowrap` triggers overflowed narrow viewports (around 375px and below), causing page-level horizontal scroll. The grid keeps the list inside its container at 320px and up without changing the desktop look.

## Security and dependencies

### Pinned Next.js and disabled image optimization

- **Decision:** `next` and `eslint-config-next` are pinned to `15.5.29`. Next 15 requires React 19, so `react` and `react-dom` are pinned to `19.2.9` and `next-themes` to `0.4.6`. `next.config.js` sets `images: { unoptimized: true }` and has no `remotePatterns`.
- **Where:** `package.json`, `next.config.js`.
- **Why:** `14.2.5` had critical advisories, and `14.2.35` still had critical ones that are fixed only in 15.5.x. `15.5.29` is the first release outside every Next advisory range. The site does not use `next/image`, so the Image Optimization API was unused attack surface flagged by `npm audit`. With `unoptimized: true`, `/_next/image` returns 404, which `tests/routes/exploration.test.ts` checks. The audit design only called for removing `remotePatterns`. Setting `unoptimized` goes one step further and disables the endpoint entirely.
