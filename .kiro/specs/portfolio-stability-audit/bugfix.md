# Bugfix Requirements Document

## Introduction

A production-readiness audit of the portfolio (Next.js 14 App Router, React 18, TypeScript, Tailwind) found defects in routing, navigation state, SEO, the contact form, dependency security, accessibility, and responsive layout. `npm run lint`, `tsc --noEmit`, and `npm run build` all pass today, so these are runtime and correctness defects rather than build failures. They were confirmed by reading the source, probing `next start` with HTTP requests, and running `npm audit`. Clause 1.13 is suspected from static analysis and must be confirmed in a browser.

Decisions recorded with the owner:

- Keep path-style section URLs (`/projects`, `/skills`, …) and remove the standalone `/etl-demo` page so that `/etl-demo` resolves to the home ETL section.
- The contact form uses a `mailto:` fallback; no backend or form service.
- The canonical contact email is `levinskyebenatiro@gmail.com`.
- Upgrade `next` and `eslint-config-next` to `15.5.29`, pinned. `14.2.35` still carried critical advisories fixed only in 15.5.x, so the owner approved the major upgrade. Next 15 requires React 19, so `react`/`react-dom` move to `19.2.9` (types `@types/react@19.2.18`, `@types/react-dom@19.2.7`) and `next-themes` to `0.4.6`, all pinned.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a visitor scrolls the home page to the ETL section (URL becomes `/etl-demo`) and then reloads, bookmarks, or shares that URL THEN the system serves the separate standalone page `src/app/etl-demo/page.tsx` instead of the home page scrolled to the ETL section, because filesystem routes take precedence over the `/etl-demo → /` rewrite

1.2 WHEN the home page URL has been changed to a section path (e.g. `/skills`) by scrolling or by a nav click, and the visitor then clicks a navbar item THEN the system treats the page as non-home (`pathname !== "/"`) and calls `requestScroll` + `router.push("/")` instead of smooth-scrolling in place

1.3 WHEN the home page is requested directly at a section path (e.g. `/skills`) THEN the system server-renders the navbar with no active item but derives a different active item on the client from `usePathname()`, producing a hydration attribute mismatch on the nav button class

1.4 WHEN a visitor first lands on a non-home page (a project detail page or a 404) and then navigates client-side to the home page THEN the system never attaches the section IntersectionObservers (the effect runs once on navbar mount), so the active navbar item and the URL stop tracking scroll position

1.5 WHEN `sitemap.xml` is generated THEN the system lists `/projects`, `/experience`, `/skills`, `/dashboard`, `/contact`, and `/etl-demo`, which are aliases of the home page (duplicate content), and hardcodes the project URLs instead of deriving them from `src/lib/data.ts`

1.6 WHEN any page is rendered THEN the system emits no `<link rel="canonical">` and sets no `metadataBase`, so the home page and each section alias are indexable as separate duplicate pages

1.7 WHEN `/projects/{slug}` is requested with a slug that is not in the project data, including case variants of valid slugs (e.g. `/projects/Scallop`) THEN the system renders it on demand, and on first request it was observed to respond with HTTP 200 and the not-found body (a soft 404)

1.8 WHEN a visitor submits the contact form THEN the system shows "Message sent!" without delivering or handing off the message anywhere

1.9 WHEN a visitor views contact details THEN the contact section shows `helloskye@gmail.com` while the footer links to `levinskyebenatiro@gmail.com`

1.10 WHEN dependencies are audited THEN the system depends on `next@14.2.5`, which `npm audit` reports as critical (including Image Optimization RCE and DoS advisories), and `next.config.js` enables Image Optimization `remotePatterns` even though `next/image` is not used anywhere

1.11 WHEN the home page HTML is served THEN the hero `<h1>` contains no text, because the typewriter starts from an empty string, so crawlers and screen readers get an empty main heading

1.12 WHEN the navbar is used with assistive technology THEN the system exposes no expanded/collapsed state or controlled region on the mobile menu toggle, and no current-item state on the active nav item

1.13 WHEN the dashboard section is viewed at 320px–375px THEN the tab list (three `whitespace-nowrap` triggers in a `w-full` list) overflows its container horizontally (suspected; confirm in browser)

1.14 WHEN the hero renders THEN the tagline reads "I build data-drive systems"

1.15 WHEN the resume download link is rendered THEN its `href` contains a literal, unencoded space (`/Levin Skye_Aligway_Resume.pdf`)

1.16 WHEN the document head is rendered THEN icon links are emitted twice, once from `metadata.icons` (claiming 32/192/512/180px sizes for a single image) and once from the `icon.png`/`apple-icon.png` file conventions, and the identical `src/app/favicon.png` is unused

1.17 WHEN the theme toggle renders THEN the system picks the icon and the next theme from `theme` instead of `resolvedTheme`, so a `"system"` theme value produces the wrong icon and a no-op first click

### Expected Behavior (Correct)

2.1 WHEN `/etl-demo` is requested (directly, on reload, or from a shared link) THEN the system SHALL serve the home page and scroll to the ETL demo section, with no separate `/etl-demo` app route

2.2 WHEN the current path is `/` or any section path (`/projects`, `/experience`, `/skills`, `/dashboard`, `/etl-demo`, `/contact`) and the visitor clicks a navbar item THEN the system SHALL smooth-scroll to that section in place, without calling `router.push`

2.3 WHEN the home page is requested at `/` or any section path THEN the system SHALL derive the navbar active item only from scroll-observer state, so server and client render identical markup with no hydration mismatch

2.4 WHEN the home page mounts after a client-side navigation from another page THEN the system SHALL attach the section observers so the active navbar item and URL track scroll position

2.5 WHEN `sitemap.xml` is generated THEN the system SHALL list only the canonical home URL and one URL per project, derived from the project data, with no section aliases

2.6 WHEN a page is rendered THEN the system SHALL set `metadataBase` to the site URL and emit a canonical URL: `/` for the home page and all section aliases, and `/projects/{slug}` for each project page

2.7 WHEN `/projects/{slug}` is requested with a slug not present in the project data, including case variants THEN the system SHALL respond with HTTP 404 and render `not-found.tsx`, without on-demand rendering of unknown slugs

2.8 WHEN a visitor submits the valid contact form THEN the system SHALL open a `mailto:` link addressed to `levinskyebenatiro@gmail.com` with subject and body built from the name, email, and message (URI-encoded), and SHALL show a confirmation that says the email app was opened rather than claiming the message was sent

2.9 WHEN contact details are shown anywhere on the site THEN the system SHALL use `levinskyebenatiro@gmail.com`

2.10 WHEN dependencies are installed THEN the system SHALL use `next@15.5.29` and `eslint-config-next@15.5.29` with `react@19.2.9` and `react-dom@19.2.9`, all pinned exactly, with no critical `npm audit` findings, and SHALL not configure Image Optimization `remotePatterns`

2.11 WHEN the home page HTML is served THEN the hero `<h1>` SHALL contain the full name "Levin Skye Aligway" as accessible text, while the typewriter animation stays decorative (`aria-hidden`)

2.12 WHEN the navbar renders THEN the mobile menu toggle SHALL expose `aria-expanded` and `aria-controls` that reference the mobile menu, and the active nav item SHALL expose `aria-current="location"`

2.13 WHEN the dashboard section is viewed at 320px or wider THEN the tab list SHALL fit or scroll within its own container, with no page-level horizontal overflow

2.14 WHEN the hero renders THEN the tagline SHALL read "I build data-driven systems and scalable applications."

2.15 WHEN the resume download link is rendered THEN its `href` SHALL be URI-encoded (`/Levin%20Skye_Aligway_Resume.pdf`) and still download the same file

2.16 WHEN the document head is rendered THEN icon links SHALL come only from the `icon.png`/`apple-icon.png` file conventions, and the unused `src/app/favicon.png` SHALL be removed

2.17 WHEN the theme toggle renders THEN the system SHALL use `resolvedTheme` to choose the icon and the next theme

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a visitor clicks a navbar item on the home page THEN the system SHALL CONTINUE TO smooth-scroll to that section, mark it active, and push `/{section}` to history

3.2 WHEN a visitor clicks a navbar item on a non-home page (a project page or 404) THEN the system SHALL CONTINUE TO navigate to the home page and scroll to the chosen section

3.3 WHEN a visitor directly loads `/projects`, `/experience`, `/skills`, `/dashboard`, or `/contact` THEN the system SHALL CONTINUE TO render the home page and scroll to that section

3.4 WHEN a visitor uses browser back/forward between section history entries on the home page THEN the system SHALL CONTINUE TO scroll to the corresponding section or to the top

3.5 WHEN the logo is clicked THEN the system SHALL CONTINUE TO scroll to the top on the home page, or navigate to `/` from other pages

3.6 WHEN `/projects/salmon` or `/projects/scallop` is requested THEN the system SHALL CONTINUE TO serve a statically generated project page with HTTP 200, the project title metadata, and the same content and layout

3.7 WHEN an unknown lowercase slug (e.g. `/projects/random-page`) or an unknown top-level path (e.g. `/project/salmon`) is requested THEN the system SHALL CONTINUE TO respond with HTTP 404 and the existing not-found page

3.8 WHEN a URL with a trailing slash is requested (e.g. `/projects/salmon/`) THEN the system SHALL CONTINUE TO 308-redirect to the path without the trailing slash

3.9 WHEN `robots.txt` is requested THEN the system SHALL CONTINUE TO allow all user agents on `/` and reference `https://www.levinskye.com/sitemap.xml`

3.10 WHEN an external link opens in a new tab THEN the system SHALL CONTINUE TO include `rel="noopener noreferrer"`

3.11 WHEN the ETL demo section's Run Pipeline and Reset buttons are used THEN the system SHALL CONTINUE TO show the same extract, transform, and load stages and output

3.12 WHEN the contact form is submitted with an empty name, an empty message, or an invalid email THEN the system SHALL CONTINUE TO block submission with native required/email validation

3.13 WHEN the theme toggle is clicked THEN the system SHALL CONTINUE TO switch between dark and light, defaulting to dark

3.14 WHEN any page is viewed at 320px, 375px, 768px, 1024px, or 1440px THEN the system SHALL CONTINUE TO present the same visual design, apart from the fixes above

3.15 WHEN `npm run lint` and `npm run build` are run THEN the system SHALL CONTINUE TO complete with no errors
