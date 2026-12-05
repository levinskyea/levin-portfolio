# Architecture

This document covers how the portfolio is structured, built, deployed, and tested, and how the Git workflow tooling fits in. For what the site must do, see [requirements.md](requirements.md). For how individual features work, see [design.md](design.md). For the contribution rules, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## System structure

The site is a Next.js 15 App Router application on React 19, written in TypeScript and styled with Tailwind CSS.

| Path                | Contents                                                                                                                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app`           | Routes and route metadata: `layout.tsx` (root layout, site metadata, theme and scroll providers), `page.tsx` (home page), `projects/[slug]/page.tsx`, `not-found.tsx`, `sitemap.ts`, `robots.ts`, app icons, `globals.css` |
| `src/components`    | Page sections (`hero`, `projects`, `etl-demo`, `dashboard`, `skills`, `experience`, `contact`), layout chrome (`navbar`, `footer`), and helpers (`theme-provider`, `fade-in`, `typewriter`)                                |
| `src/components/ui` | Small shadcn-style primitives built on Radix UI: `badge`, `button`, `card`, `input`, `label`, `skeleton`, `tabs`                                                                                                           |
| `src/context`       | `scroll-context.tsx`, which owns the active-section state shared by the navbar and the home page                                                                                                                           |
| `src/hooks`         | `use-active-section.ts`, which observes sections and scrolls to them                                                                                                                                                       |
| `src/lib`           | Pure data and helpers: `data.ts` (projects and content), `sections.ts` (`SECTIONS` list), `site.ts` (`SITE_URL`), `contact.ts` (`mailto` builder), `utils.ts` (`cn`)                                                       |
| `public`            | Files served as-is: `favicon.png` and the resume PDF                                                                                                                                                                       |

Code in `src` imports through the `@/` alias, which maps to `src/`.

## Rendering

- Every route is statically generated at build time. There is no server data fetching and no API route.
- The home page renders all sections on one page. `next.config.js` rewrites each section path (`/projects`, `/dashboard`, `/skills`, `/experience`, `/contact`, `/etl-demo`) to `/`, so deep links render the home page and the client scrolls to the section. The rewrite list must match `SECTIONS` in `src/lib/sections.ts`, and `tests/unit/sections.test.ts` guards that.
- `projects/[slug]` prerenders one page per project from `generateStaticParams`. `dynamicParams = false` makes any other slug, including case variants, a 404.
- The home page and its aliases share the canonical URL `/`. The sitemap lists only canonical URLs: the home page plus one entry per project.
- `images.unoptimized` is set because `next/image` is not used, which disables the image optimization endpoint.

## Build and deployment

`npm run build` runs `next build`. `next.config.js` sets `output: "standalone"`, so the build also emits a self-contained server in `.next/standalone`.

Production hosting is Vercel, which builds the repository and serves it from its CDN.

The `Dockerfile` provides a self-hosted alternative on `node:24.22.0-bookworm-slim`:

| Stage     | Purpose                                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deps`    | `npm ci` from the lockfile, with an npm cache mount                                                                                                               |
| `builder` | Copies the source and runs `npm run build`                                                                                                                        |
| `test`    | Optional. Runs `npm run lint`, `npm test`, and `npm run test:routes`. Build it with `docker build --target test .`                                                |
| `runner`  | Default image. Copies only `public`, `.next/standalone`, and `.next/static`, runs as the unprivileged `node` user, exposes port 3000, and starts `node server.js` |

The runner has a `HEALTHCHECK` that fetches `/robots.txt` every 30 seconds. `compose.yaml` defines one `web` service that builds the image, maps port 3000, and restarts unless stopped (`docker compose up -d --build`).

## Test layout

All test configuration lives in `tests/`: `vitest.config.mts`, `vitest.routes.config.mts`, and `tsconfig.json`. Tests use Vitest and fast-check.

| Suite          | Command               | What it does                                                                                                                                                                         |
| -------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/unit`   | `npm test`            | Unit and fast-check property tests for pure helpers in `src/lib`, run in Node                                                                                                        |
| `tests/routes` | `npm run test:routes` | HTTP checks of status codes, rewrites, canonical tags, and the sitemap. A global setup starts `next start` on a production build, or uses `ROUTE_BASE_URL` to probe a running server |

Run the route suite on Linux, for example through `docker build --target test .` or CI. On Windows, NTFS resolves prerendered files case-insensitively, so the case-variant checks for `/projects/Scallop` are unreliable. The suite passes on a fresh build, but repeated case-variant requests against the same build can persist a not-found entry for `scallop` in `.next/server/route-cache`. Rebuild before rerunning. Linux matches production hosting.

## Git workflow tooling

This is the target architecture being added on `chore/git-workflow`. The rules are described in [CONTRIBUTING.md](../CONTRIBUTING.md).

Every enforcement point calls the same rules engine, so local hooks, CI, and the release script can't drift apart.

```mermaid
flowchart LR
  subgraph rules["scripts/git (pure)"]
    R[rules.mts<br/>branch, commit, tag, history]
    S[semver.mts<br/>parse, format, compare]
    P[release-plan.mts<br/>preconditions, steps, version files]
  end
  subgraph io["scripts/git (I/O)"]
    G[git.mts<br/>execFileSync wrapper]
  end
  CM[".husky/commit-msg → commit-msg.mts"] --> R
  PP[".husky/pre-push → pre-push.mts"] --> R
  PP --> G
  PR["check-pr.mts"] --> R
  PR --> G
  REL["scripts/release.mts"] --> P
  REL --> G
  P --> S
  R --> S
  CI[".github/workflows/ci.yml"] --> PR
  CI --> B["lint, build, test, test:routes"]
```

- Pure modules: `semver.mts` parses and compares versions, `rules.mts` validates branch names, commit messages, tags, and commit ranges, and `release-plan.mts` checks release preconditions and rewrites version fields. They have no I/O and are covered by property tests in `tests/unit/git`.
- I/O: `git.mts` runs `git` through `execFileSync` with argument arrays, so branch names and messages never pass through a shell.
- Entry points:
  - `.husky/commit-msg` runs `commit-msg.mts`, which checks each commit message and allows `fixup!`, `squash!`, and `amend!` commits.
  - `.husky/pre-push` runs `pre-push.mts`, which checks branch and tag names and every commit not yet on a remote, rejecting merge commits and autosquash commits.
  - `check-pr.mts` (`npm run check:pr`) runs in CI. It checks the PR branch name, requires the branch to be rebased onto the base, and validates every commit in `origin/<base>..head`.
  - `scripts/release.mts` (`npm run release -- X.Y.Z`) runs on a clean, synced `develop`. It commits `release(vX.Y.Z)`, creates the annotated tag, fast-forwards `main`, and prints the push commands without pushing.
- Hooks are installed by husky through the `prepare` script during `npm install`. Installation is skipped when `.git` is missing (Docker, Vercel) or `HUSKY=0`.
- `.github/workflows/ci.yml` runs on pull requests and on pushes to `develop` and `main`. The `workflow` job runs `check-pr.mts` on pull requests. The `build` job runs lint, build, unit tests, and route tests on Linux. Actions are pinned to full commit SHAs, permissions are `contents: read`, and branch names reach scripts through `env` only.
- The scripts are `.mts` files run directly by Node 24 type stripping, with no build step. `.nvmrc` pins the Node version used by CI to match the Dockerfile. `npm run typecheck:scripts` type-checks them against `scripts/tsconfig.json`.
