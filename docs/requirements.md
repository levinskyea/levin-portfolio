# Requirements

This document states what the portfolio site at `https://www.levinskye.com` must do. It reflects the behavior settled by the portfolio stability audit (`.kiro/specs/portfolio-stability-audit/bugfix.md`). Implementation details live in [design.md](design.md) and [architecture.md](architecture.md).

## Functional requirements

### 1. Home page sections

1.1 The home page renders these sections in order: hero, projects, experience, skills, dashboard, ETL demo, contact.

1.2 The hero shows the name "Levin Skye Aligway" as the page `<h1>`, the tagline "I build data-driven systems and scalable applications.", the location, a resume download link, a "View Projects" button, and links to GitHub, LinkedIn, and YouTube.

1.3 The resume link points to `/Levin%20Skye_Aligway_Resume.pdf` (URI-encoded) and downloads the PDF in `public/`.

1.4 The projects section shows one card per project in `src/lib/data.ts`, each linking to `/projects/{slug}`.

1.5 The dashboard section shows sample monitoring data in three tabs: System Activity, Incident Counts, and Incident Log.

1.6 The ETL demo section runs a client-side pipeline over built-in sample records. Run Pipeline steps through the extract, transform (normalize severity, format timestamps, deduplicate), and load stages. Reset returns it to idle.

### 2. Navigation

2.1 The navbar lists Projects, Experience, Skills, Dashboard, ETL Demo, and Contact.

2.2 On the home page (`/` or any section path), clicking a nav item smooth-scrolls to that section, marks it active, and pushes `/{section}` to history.

2.3 On any other page (a project page or the 404 page), clicking a nav item navigates to `/` and then scrolls to the chosen section.

2.4 Clicking the logo scrolls to the top on the home page, or navigates to `/` from other pages.

2.5 While the visitor scrolls the home page, the active nav item and the URL track the visible section. This also works after arriving at the home page through client-side navigation.

2.6 Browser back and forward between section history entries scroll to the matching section, or to the top.

2.7 The active nav item comes only from scroll state, so server and client render identical markup.

### 3. Routes and section deep links

3.1 `/` serves the home page.

3.2 `/projects`, `/experience`, `/skills`, `/dashboard`, `/etl-demo`, and `/contact` serve the home page document and scroll to the matching section. This applies to direct loads, reloads, bookmarks, and shared links.

3.3 No section path has its own standalone page.

3.4 The list of section paths in `src/lib/sections.ts` (`SECTIONS`) and the rewrites in `next.config.js` must stay identical.

### 4. Project pages

4.1 `/projects/salmon` and `/projects/scallop` serve statically generated project pages with HTTP 200. Each shows the title, subtitle, tools, a GitHub link, an overview, the problem and solution, and the data flow.

4.2 Project pages are generated only from the project data. A slug not in the data, including a case variant such as `/projects/Scallop`, responds with HTTP 404 and the not-found page.

4.3 Unknown paths such as `/project/salmon` respond with HTTP 404 and the not-found page.

4.4 A URL with a trailing slash, such as `/projects/salmon/`, 308-redirects to the same path without it.

### 5. SEO

5.1 `metadataBase` is set to `https://www.levinskye.com`.

5.2 The home page and every section path emit the canonical URL `/`. Each project page emits `/projects/{slug}` as its canonical URL and uses the project title in its page title.

5.3 `sitemap.xml` lists the home URL and one URL per project, derived from `src/lib/data.ts`. It lists no section paths.

5.4 `robots.txt` allows all user agents on `/` and references `https://www.levinskye.com/sitemap.xml`.

5.5 Icon links come only from the `src/app/icon.png` and `src/app/apple-icon.png` file conventions.

### 6. Contact

6.1 The contact email shown anywhere on the site is `levinskyebenatiro@gmail.com` (`CONTACT_EMAIL` in `src/lib/contact.ts`).

6.2 The contact form requires a name, a valid email, and a message, using native `required` and `type="email"` validation.

6.3 Submitting a valid form opens a `mailto:` link to the contact email. The subject and body contain the name, email, and message, URI-encoded. There is no backend or form service.

6.4 After submission, the form is replaced by a confirmation saying the email app should now be open, with a direct `mailto:` link as a fallback. It does not claim the message was sent.

### 7. Theme

7.1 The site defaults to the dark theme and follows the system theme when set to it.

7.2 The theme toggle chooses its icon and the next theme from the resolved theme, switching between dark and light on every click.

## Non-functional requirements

### 8. Accessibility

8.1 The hero `<h1>` contains "Levin Skye Aligway" as real text (visually hidden with `sr-only`). The typewriter animation is decorative and `aria-hidden`.

8.2 The mobile menu toggle exposes `aria-expanded` and `aria-controls` referencing the mobile menu. The active nav item exposes `aria-current="location"`.

8.3 Icon-only links and buttons have an `aria-label`, and decorative icons are `aria-hidden`.

8.4 The target Lighthouse accessibility score is 95 or higher. Automated checks do not prove WCAG conformance. Full validation needs manual testing with assistive technologies and an expert review, which is tracked as an open item.

### 9. Responsiveness

9.1 Every page presents the intended layout at 320, 375, 768, 1024, and 1440px widths.

9.2 No page scrolls horizontally at 320px or wider. Wide content, such as the dashboard tab list and data tables, fits or scrolls within its own container.

### 10. Security

10.1 Image optimization is disabled (`images.unoptimized`), so the `/_next/image` endpoint is not served. `next/image` is not used.

10.2 Every external link that opens in a new tab includes `rel="noopener noreferrer"`.

10.3 `next` and `eslint-config-next` are pinned exactly to `14.2.35`. The remaining Next 14 advisories, fixed only in 15.5.24 and later, are tracked in a separate GitHub issue for a major upgrade.

10.4 The site collects no data on a server. The contact form hands the message to the visitor's own email app.

### 11. Performance

11.1 The home page and all project pages are statically generated at build time. Unknown project slugs are not rendered on demand.

11.2 The site builds as a standalone server (`output: "standalone"`) for the Docker image.

### 12. Quality gates

12.1 `npm run lint` and `npm run build` complete with no errors.

12.2 `npm test` (unit tests) and `npm run test:routes` (HTTP route and SEO checks against `next start`) pass.
