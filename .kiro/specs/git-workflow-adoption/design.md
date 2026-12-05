# Design Document

## Overview

This design adopts the linear Git workflow in `levin-portfolio`. It has three parts:

1. Rules engine: pure TypeScript modules that decide whether a branch name, commit message, commit range, tag name, or release request is valid. Hooks, CI, and the release script all call the same rules, so local and remote behavior can't drift apart.
2. Enforcement points: husky-managed `commit-msg` and `pre-push` hooks, a GitHub Actions workflow, and an `npm run release` script.
3. Repository operations: create `develop`, land the stability-audit work on `fix/portfolio-stability-audit`, land the tooling on `chore/git-workflow` with its docs commit first, then cut `v0.1.0`.

### Key decisions

| Decision                 | Choice                                                                                               | Why                                                                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hook manager             | `husky` 9.x, exact pinned version, `"prepare": "husky"`                                              | Standard choice. Installs hooks during `npm install`, prints a notice instead of failing when `.git` is missing (Docker build, Vercel), and skips installation when `HUSKY=0`.                                      |
| Validators               | Own modules in `scripts/git/*.mts` instead of commitlint                                             | The rules are narrower than Conventional Commits (no scopes, four types, `release(vX.Y.Z)`, forbidden descriptions). Owning them keeps dependencies small and lets fast-check test them directly.                   |
| Script runtime           | Node 24 built-in type stripping, `.mts` files                                                        | No build step or `tsx` dependency. `.mts` makes the files ESM without changing `package.json` `type`. Code is limited to erasable syntax: no enums, namespaces, or parameter properties.                            |
| Range of commits checked | Pre-push checks only commits that no remote-tracking ref can reach. CI checks `origin/<base>..head`. | The existing free-form history on `main` is never flagged and never rewritten.                                                                                                                                      |
| Linear history in CI     | Fail when the base tip is not an ancestor of the head                                                | Enforces "rebase onto latest develop" without branch protection settings.                                                                                                                                           |
| Release script           | Prepares everything locally and prints the push commands                                             | Pushing to `origin` stays an explicit owner action.                                                                                                                                                                 |
| Imperative mood          | Not machine-checked                                                                                  | A heuristic like rejecting words ending in `-ed` would also reject valid words like "embed", so mood is left to review and documented in CONTRIBUTING. Forbidden descriptions catch the common low-quality headers. |
| Git default headers      | `Merge …` and `Revert "…"` are rejected                                                              | Merge commits are not allowed. Reverts are reworded as `fix: revert <change>`.                                                                                                                                      |

## Architecture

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

```mermaid
sequenceDiagram
  participant Dev
  participant Git
  participant Hooks
  participant GitHub as GitHub Actions
  Dev->>Git: git switch -c fix/x develop
  Dev->>Git: git commit -m "fix: ..."
  Git->>Hooks: commit-msg (Local_Mode)
  Dev->>Git: git rebase --autosquash develop
  Dev->>Git: git push -u origin fix/x
  Git->>Hooks: pre-push (Strict_Mode, branch name, no merges)
  Dev->>GitHub: gh pr create --base develop
  GitHub->>GitHub: workflow checks + build checks
  Dev->>GitHub: gh pr merge --rebase (or --squash)
  Dev->>Git: npm run release -- X.Y.Z (on develop)
  Dev->>Git: git push origin develop main vX.Y.Z
```

## Components and Interfaces

### File layout

```
.gitattributes                    # .husky/* text eol=lf (hooks must keep LF on Windows)
.nvmrc                            # 24.22.0, matches Dockerfile NODE_VERSION
.husky/commit-msg                 # node scripts/git/commit-msg.mts "$1"
.husky/pre-push                   # node scripts/git/pre-push.mts "$@"
.github/workflows/ci.yml
scripts/tsconfig.json             # noEmit, allowImportingTsExtensions, erasableSyntaxOnly, module nodenext
scripts/git/semver.mts
scripts/git/rules.mts
scripts/git/release-plan.mts
scripts/git/git.mts
scripts/git/commit-msg.mts
scripts/git/pre-push.mts
scripts/git/check-pr.mts
scripts/release.mts
tests/unit/git/*.test.ts          # property, example, and temp-repo integration tests
docs/requirements.md
docs/design.md
docs/architecture.md
CONTRIBUTING.md
.kiro/steering/git-workflow.md
```

Root `tsconfig.json` adds `scripts` to `exclude`, the same way it already excludes `tests`. `next lint` only lints `src`, `app`, `pages`, `components`, and `lib` by default, so it doesn't touch `scripts/`. `tests/tsconfig.json` adds `allowImportingTsExtensions: true` so tests can import `../../../scripts/git/rules.mts`.

`package.json` additions:

```json
{
  "scripts": {
    "prepare": "husky",
    "release": "node scripts/release.mts",
    "check:pr": "node scripts/git/check-pr.mts",
    "typecheck:scripts": "tsc -p scripts/tsconfig.json"
  },
  "devDependencies": { "husky": "<exact 9.x version>" }
}
```

If the installed Node prints a type-stripping `ExperimentalWarning`, the hook and script commands add `--disable-warning=ExperimentalWarning`.

### `semver.mts`

```ts
export interface Semver {
  major: number;
  minor: number;
  patch: number;
}
export function parseSemver(text: string): Semver | null; // ^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$, each part a safe integer
export function formatSemver(v: Semver): string;
export function compareSemver(a: Semver, b: Semver): -1 | 0 | 1; // lexicographic on (major, minor, patch)
```

### `rules.mts`

```ts
export const ALLOWED_TYPES = ["feat", "fix", "chore", "docs"] as const;
export const BRANCH_PREFIXES = ["feature", "fix", "chore", "docs"] as const;
export const PROTECTED_BRANCHES = ["main", "develop"] as const;
export const MAX_HEADER_LENGTH = 72;

export type Mode = "local" | "strict";
export type RuleId =
  | "branch-name"
  | "empty-message"
  | "git-default-header"
  | "autosquash"
  | "header-length"
  | "blank-line"
  | "type"
  | "description-empty"
  | "description-case"
  | "description-period"
  | "description-forbidden"
  | "merge-commit"
  | "tag-name";

export type Verdict =
  | { ok: true }
  | { ok: false; rule: RuleId; message: string };

export function validateBranchName(name: string): Verdict;
export function stripComments(message: string): string; // drops lines starting with "#", trims trailing blank lines
export function validateCommitMessage(message: string, mode: Mode): Verdict;
export function formatReleaseHeader(v: Semver): string; // "release(v1.2.3)"
export function parseReleaseHeader(header: string): Semver | null;
export function validateTagName(name: string): Verdict; // "v" + Semver

export interface CommitInfo {
  sha: string;
  parents: string[];
  message: string;
}
export interface Violation {
  sha: string;
  header: string;
  rule: RuleId;
  message: string;
}
export function validateHistory(commits: CommitInfo[], mode: Mode): Violation[];
export function formatViolations(violations: Violation[]): string;
```

Commit message rule order. The first failing rule is the one reported:

1. `empty-message`: no non-empty header remains after comments are stripped.
2. `git-default-header`: the header starts with `Merge ` or `Revert "`.
3. `autosquash`: the header starts with `fixup! `, `squash! `, or `amend! `. Local_Mode accepts at this point. Strict_Mode rejects and suggests `git rebase --autosquash develop`.
4. `header-length`: the header is longer than 72 characters.
5. `blank-line`: line 2 exists and is not empty.
6. Release_Header: if the header matches `release(v<semver>)` exactly, the message is accepted.
7. `type`: the header must match `^(feat|fix|chore|docs): `. Scopes, `!`, a missing space, and unknown types all fail here.
8. `description-empty`: the description is empty or starts with whitespace.
9. `description-case`: the description starts with an uppercase letter (`/^\p{Lu}/u`).
10. `description-period`: the description ends with `.`.
11. `description-forbidden`: the description, compared case-insensitively, equals `fix`, `update`, `cleanup`, `wip`, or `misc changes`, or starts with `merge branch` or `merge pull request`.

The body (everything after the blank line 2) is never inspected.

`validateHistory` returns one `merge-commit` violation for each commit with more than one parent. It also returns the message violation, if any, for each commit. Commits keep their input order.

Rejection output format, shared by every entry point:

```
error: commit message rejected (description-case)
  header:   "feat: Add parameterized SQL generation"
  problem:  the description must start with a lowercase letter
  expected: <type>: <description>   types: feat, fix, chore, docs   or release(vX.Y.Z)
  example:  feat: add parameterized sql generation
```

Branch rejections list the name, the allowed prefixes, and the example `feature/contact-form-validation`.

### `git.mts`

```ts
export function git(
  args: string[],
  options?: { cwd?: string; input?: string },
): string; // execFileSync("git", args), utf8, trimmed; throws GitError
export function gitOk(args: string[], options?: { cwd?: string }): boolean; // exit status 0?
export function readCommits(range: string[], cwd?: string): CommitInfo[]; // git log --format=%H%x1f%P%x1f%B%x1e <range...>
export function parseLog(raw: string): CommitInfo[]; // pure, unit tested
```

Arguments are always passed as arrays, so branch names and messages never go through a shell.

### `commit-msg.mts`

Reads the file path from `argv[2]`, calls `validateCommitMessage(text, "local")`, prints the rejection to stderr, and exits 1 on rejection and 0 on success.

### `pre-push.mts`

Git passes `<remote-name> <url>` as arguments and lines of `<local-ref> <local-sha> <remote-ref> <remote-sha>` on stdin.

```ts
export interface RefUpdate {
  localRef: string;
  localSha: string;
  remoteRef: string;
  remoteSha: string;
}
export function parsePushLines(stdin: string): RefUpdate[]; // pure
export function classify(u: RefUpdate): "delete" | "branch" | "tag" | "other"; // delete when localSha is all zeros
```

For each update:

- `delete`: skip it.
- `tag`: run `validateTagName` on the name after `refs/tags/`.
- `branch`: run `validateBranchName` on the name after `refs/heads/` in `remoteRef`. Then read the commits from `git log <localSha> --not --remotes` and run `validateHistory(commits, "strict")`.
- `other`: skip it. This covers notes and other refs.

All violations are collected first. If there are any, the hook prints them and exits 1.

### `check-pr.mts` (CI)

```
node scripts/git/check-pr.mts --base-ref <branch> --head <sha> --branch <head-branch-name>
```

1. Resolve `base = git rev-parse origin/<base-ref>`.
2. Run `validateBranchName(branch)`.
3. Check `git merge-base --is-ancestor <base> <head>`. If it fails, print `rebase onto origin/<base-ref>: git fetch origin && git rebase origin/<base-ref>`.
4. Run `validateHistory(readCommits([`${base}..${head}`]), "strict")`.
5. Print every failure and exit 1 if there was any.

### `release-plan.mts`

```ts
export interface ReleaseState {
  requested: string | undefined;
  currentBranch: string | null; // null when HEAD is detached
  dirty: boolean; // git status --porcelain is not empty (includes untracked)
  developSha: string;
  originDevelopSha: string | null; // after git fetch origin --tags
  tags: string[]; // git tag --list; non-release names are ignored
  packageVersion: string;
  mainIsAncestorOfDevelop: boolean;
}
export type ReleaseError =
  | "argument"
  | "branch"
  | "dirty"
  | "out-of-sync"
  | "version-not-greater"
  | "main-not-ancestor";
export type ReleasePlan =
  | {
      ok: true;
      version: Semver;
      tag: string;
      header: string;
      allowEmpty: boolean;
    }
  | { ok: false; error: ReleaseError; message: string };

export function planRelease(state: ReleaseState): ReleasePlan; // checks in ReleaseError order
export function setPackageVersion(
  packageJsonText: string,
  version: string,
): string; // sets "version"
export function setLockVersion(lockText: string, version: string): string; // sets "version" and packages[""].version
```

`setPackageVersion` and `setLockVersion` parse the JSON, change only the version fields, and write it back with `JSON.stringify(obj, null, 2) + "\n"`. That matches npm's formatting, so the diff only touches the version lines.

### `release.mts`

1. Read the state, using `git fetch origin --tags` before comparing `develop` with `origin/develop`.
2. Call `planRelease`. On an error, print the message and exit 1. Nothing has changed at this point.
3. Run these steps in order, recording each completed step and its undo command:

| Step                                       | Command                                                                                         | Undo                                                                       |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Write versions (skipped when `allowEmpty`) | write `package.json`, `package-lock.json`                                                       | `git restore --staged --worktree package.json package-lock.json`           |
| Commit                                     | `git add package.json package-lock.json` then `git commit [--allow-empty] -m "release(vX.Y.Z)"` | `git reset --soft HEAD~1`                                                  |
| Tag                                        | `git tag -a vX.Y.Z -m "release(vX.Y.Z)"`                                                        | `git tag -d vX.Y.Z`                                                        |
| Fast-forward main                          | `git switch main` then `git merge --ff-only develop` then `git switch develop`                  | `git switch main && git reset --keep <old-main-sha> && git switch develop` |

4. On success, print:

```
git push origin develop
git push origin main
git push origin vX.Y.Z
```

5. If a step fails, print the completed steps, the undo commands in reverse order, and exit 1.

The executor takes an injectable `run(step)` function so tests can simulate a failure at any step.

### CI workflow (`.github/workflows/ci.yml`)

```yaml
name: ci
on:
  pull_request:
    branches: [develop, main]
    types: [opened, synchronize, reopened]
  push:
    branches: [develop, main]
permissions:
  contents: read
env:
  HUSKY: "0"
jobs:
  workflow:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<full-sha> # v4.x
        with:
          { fetch-depth: 0, ref: "${{ github.event.pull_request.head.sha }}" }
      - uses: actions/setup-node@<full-sha> # v4.x
        with: { node-version-file: .nvmrc, cache: npm }
      - run: npm ci
      - env:
          BASE_REF: ${{ github.base_ref }}
          HEAD_REF: ${{ github.head_ref }}
          HEAD_SHA: ${{ github.event.pull_request.head.sha }}
        run: node scripts/git/check-pr.mts --base-ref "$BASE_REF" --head "$HEAD_SHA" --branch "$HEAD_REF"
  build:
    runs-on: ubuntu-latest
    steps:
      - checkout, setup-node, npm ci (same pins)
      - run: npm run lint
      - run: npm run build
      - run: npm test
      - run: npm run test:routes
```

Branch names are passed through `env` and never interpolated into `run`. A pull request branch name can contain shell metacharacters, so this prevents script injection. The route suite runs on Linux, which avoids the NTFS case-insensitivity problem recorded in the audit spec.

### Documentation

- `docs/requirements.md` covers the site's purpose, sections, routes and deep links, SEO, contact, accessibility, responsiveness, and the security and performance constraints. It draws on the audit's expected behavior.
- `docs/design.md` covers section rewrites and `SECTIONS`, `ScrollContext`-owned active-section state, canonical metadata and the data-driven sitemap, the `mailto` contact flow, theme handling, and the dashboard's responsive tabs.
- `docs/architecture.md` covers the App Router layout (`src/app`, `components`, `context`, `hooks`, `lib`), the static generation and `dynamicParams = false` decisions, Vercel and the Docker standalone image, the test layout (`tests/unit`, `tests/routes`), and the Git tooling diagram above.
- `CONTRIBUTING.md` covers the branch model, naming, documentation-first updates, the commit format with good and bad examples, the `fixup!` and `git rebase --autosquash develop` loop, the merge strategies (`gh pr merge --rebase` or `--squash`, never `--merge`), the release steps, rewording `Merge` and `Revert` headers, the Node version, and how to bypass hooks (`--no-verify` is discouraged and CI still enforces the rules).
- `.kiro/steering/git-workflow.md` is always included (no front matter). It holds the workflow rules plus the `npm run release` and `check:pr` commands.
- `README.md` gets a "Contributing" section linking the four documents.

### Repository operation plan

Operations that touch `origin` (pushes, PR creation and merge, issue creation) are confirmed with the owner before they run.

1. `git switch -c develop main`, then `git push -u origin develop`.
2. `git switch -c fix/portfolio-stability-audit develop`. The working-tree changes carry over. Commit them in this order:

| #   | Header                                                   | Files                                                                                                                                                                                                             |
| --- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs: add portfolio stability audit spec`               | `.kiro/specs/portfolio-stability-audit/**`                                                                                                                                                                        |
| 2   | `chore: upgrade next and add vitest route checks`        | `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.js`, `tests/tsconfig.json`, `tests/vitest*.mts`, `tests/routes/**`                                                                             |
| 3   | `fix: keep navigation state in sync on section routes`   | `src/app/etl-demo/page.tsx` (deleted), `src/lib/sections.ts`, `src/context/scroll-context.tsx`, `src/hooks/use-active-section.ts`, `src/app/page.tsx`, `src/components/navbar.tsx`, `tests/unit/sections.test.ts` |
| 4   | `fix: correct canonical urls, sitemap, and project 404s` | `src/lib/site.ts`, `src/app/layout.tsx`, `src/app/favicon.png` (deleted), `src/app/projects/[slug]/page.tsx`, `src/app/sitemap.ts`, `src/lib/data.ts`                                                             |
| 5   | `fix: open the email app from the contact form`          | `src/lib/contact.ts`, `src/components/contact.tsx`, `src/components/footer.tsx`, `tests/unit/mailto.test.ts`                                                                                                      |
| 6   | `fix: improve hero accessibility and resume link`        | `src/components/hero.tsx`                                                                                                                                                                                         |
| 7   | `fix: prevent dashboard tab overflow on mobile`          | `src/components/dashboard.tsx`                                                                                                                                                                                    |
| 8   | `chore: add docker image with linux test stage`          | `Dockerfile`, `compose.yaml`, `.dockerignore`, `README.md`                                                                                                                                                        |

Files are committed whole. A file that mixes concerns goes with the capability it mostly serves. For example, `next.config.js` goes in commit 2 for `images.unoptimized`, and `navbar.tsx` goes in commit 3 together with its ARIA and theme fixes. `.kiro/specs/git-workflow-adoption/**` stays uncommitted until the tooling branch. Before integrating, verify that `npm run lint`, `npm run build`, and `npm test` pass at the tip. Then fast-forward `develop` with `git switch develop && git merge --ff-only fix/portfolio-stability-audit`, or open a PR and merge it with `gh pr merge --rebase`, and push. Record two GitHub issues: "Upgrade Next.js to a patched major (15.5.24+)" and "Run Lighthouse/axe and assistive-technology review". 3. `git switch -c chore/git-workflow develop`, with these commits:

| #   | Header                                                          | Contents                                                                                                                                                                                            |
| --- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs: define git workflow and project documentation`           | `docs/*`, `CONTRIBUTING.md`, `.kiro/steering/git-workflow.md`, `README.md` link, `.kiro/specs/git-workflow-adoption/**`                                                                             |
| 2   | `chore: validate branch names and commit messages in git hooks` | `scripts/git/{semver,rules,git,commit-msg,pre-push}.mts`, `scripts/tsconfig.json`, `.husky/*`, `.gitattributes`, `package.json`, `package-lock.json`, `tsconfig.json`, `tests/tsconfig.json`, tests |
| 3   | `chore: check pull requests in ci`                              | `.github/workflows/ci.yml`, `scripts/git/check-pr.mts`, `.nvmrc`, tests                                                                                                                             |
| 4   | `chore: add release script`                                     | `scripts/release.mts`, `scripts/git/release-plan.mts`, tests                                                                                                                                        |

Push the branch, which exercises the pre-push hook, and open a PR to `develop`, which exercises the CI workflow. Merge with rebase or squash. Then run `npm run check:pr -- --base-ref main --head develop --branch develop` locally to confirm that every commit after `main` passes Strict_Mode, including the audit commits made before the hooks existed. 4. On a clean, synced `develop`, run `npm run release -- 0.1.0`. `package.json` is already `0.1.0`, so this creates an empty `release(v0.1.0)` commit. After the owner confirms, run the printed push commands.

## Data Models

| Model                          | Fields                                             | Notes                                                                 |
| ------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------- |
| `Semver`                       | `major`, `minor`, `patch: number`                  | Safe integers only. Strings with leading zeros are rejected.          |
| `Verdict`                      | `ok`, plus `rule` and `message` when `ok` is false | One result per validation.                                            |
| `CommitInfo`                   | `sha`, `parents[]`, `message`                      | Parsed from `git log` with `\x1f` field and `\x1e` record separators. |
| `Violation`                    | `sha`, `header`, `rule`, `message`                 | Output of `validateHistory`, printed abbreviated to 7 characters.     |
| `RefUpdate`                    | `localRef`, `localSha`, `remoteRef`, `remoteSha`   | One per pre-push stdin line.                                          |
| `ReleaseState` / `ReleasePlan` | see above                                          | Pure planner input and output.                                        |

## Error Handling

| Situation                                                | Behavior                                                                                                                               |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Invalid commit message at commit time                    | The hook prints the rejection to stderr and exits 1. Git aborts and keeps the message in `.git/COMMIT_EDITMSG` for `git commit -e -F`. |
| Invalid branch, message, merge commit, or tag on push    | The hook lists every violation with the short SHA and header, then exits 1. Nothing is sent.                                           |
| `git` not on PATH or a `git` command fails inside a hook | Prints `error: git failed: <args>: <stderr>` and exits 1. It fails closed.                                                             |
| `node` missing in a GUI Git client                       | Husky reports that the command wasn't found. CONTRIBUTING documents the Node requirement.                                              |
| No `.git` during `npm ci` (Docker, Vercel)               | Husky prints a notice and exits 0, so the install keeps going.                                                                         |
| PR not rebased                                           | CI fails with the exact rebase command.                                                                                                |
| Release precondition fails                               | The script prints the specific error and exits 1 before any write.                                                                     |
| Release step fails midway                                | The script prints the completed steps and the undo commands in reverse order, then exits 1. It never rolls back automatically.         |
| `git fetch` fails in release                             | Treated as `out-of-sync` with the fetch error included, so the release is refused.                                                     |

## Testing Strategy

- Library: `fast-check` 4.11.0 (already a dev dependency) with Vitest 4.1.12. Each property runs with `numRuns: 200` and carries the comment `// Feature: git-workflow-adoption, Property N: <title>`.
- Property tests (`tests/unit/git/*.property.test.ts`) cover Properties 1 to 11 below.
- Example and edge-case tests cover:
  - `main` and `develop` acceptance
  - Git default `Merge branch 'x'`, `Merge pull request #1 from a/b`, and `Revert "feat: x"` rejections
  - 72- and 73-character headers
  - `feat:` and `feat:  x`
  - the strict autosquash message containing `git rebase --autosquash develop`
  - deletion lines in `parsePushLines`
  - `parseLog` on multi-line bodies
  - the executor reporting completed steps and undo commands when a step fails
  - static checks of `ci.yml`: every `uses:` ends in a 40-character hex SHA, `permissions` is `contents: read` only, and `HUSKY` is `"0"`
- Integration tests (`tests/unit/git/*.integration.test.ts`) create temporary repositories with a bare `origin` under `os.tmpdir()`. They run git with `-c user.name=test -c user.email=test@example.com` so no git config is modified. They cover:
  - the commit-msg hook's exit codes (5.1 to 5.3)
  - pre-push range selection, branch-name, merge, tag, and report checks (6.1 to 6.7)
  - `check-pr` branch, ancestor, and range checks (8.2 to 8.4)
  - an end-to-end `release.mts` run, asserting the commit, annotated tag, fast-forwarded `main`, the printed push commands, and an unchanged bare remote (9.2 to 9.5)
- Smoke checks (manual or one-time):
  - hooks are installed after `npm install`
  - `docker build --target test .` still succeeds with `prepare: husky` and no `.git`
  - the first PR triggers CI, and pushes to `develop` run the build job
  - the documents exist and README links to them
  - the repository operations: `develop` tracking, unchanged `main` ancestry, the audit commit list, issues created, the `v0.1.0` tag, and `main` equal to the release commit
- Type checking: `npm run typecheck:scripts`.

## Correctness Properties

### Property 1: Branch validator matches the reference model

_For any_ string `name`, `validateBranchName(name).ok` is true exactly when `name` is `main`, is `develop`, or matches `^(feature|fix|chore|docs)/[a-z0-9]+(-[a-z0-9]+)*$`. For every rejected name, the message contains the name, all four prefixes, and an example of a valid name. Generators mix arbitrary strings with valid names mutated by uppercasing, `_`, spaces, `--`, trailing `-`, or a wrong prefix.

**Validates: Requirements 2.1, 2.3, 2.4**

### Property 2: Well-formed conventional headers are accepted

_For any_ Allowed_Type `t` and any description `d` that starts with a lowercase letter or digit, does not end with `.`, is not a Forbidden_Description, and keeps `t: d` within 72 characters, `validateCommitMessage("t: d", mode)` is accepted in both modes.

**Validates: Requirements 3.2**

### Property 3: Comment lines and bodies do not change the verdict

_For any_ message `m` and the verdict `v = validateCommitMessage(m, mode)`, the verdict is still `v` after either change: inserting any number of `#`-prefixed lines at any position, or appending `"\n\n" + body` for any body to a single-line `m`.

**Validates: Requirements 3.1, 3.12**

### Property 4: Release headers round-trip and are accepted

_For any_ Semver `v`, `parseReleaseHeader(formatReleaseHeader(v))` deep-equals `v`, and `validateCommitMessage(formatReleaseHeader(v), mode)` is accepted in both modes. _For any_ Semver string `s`, `formatSemver(parseSemver(s))` equals `s`.

**Validates: Requirements 3.3**

### Property 5: Invalid types are rejected

_For any_ header of the form `x: d` where `x` is not an Allowed_Type, or `t(scope): d`, `t!: d`, or `t:d` for an Allowed_Type `t`, where the header is not a Release_Header, not an Autosquash_Commit header, and not a Git default header, `validateCommitMessage` rejects it with rule `type`.

**Validates: Requirements 3.4**

### Property 6: Single-rule mutations of a valid message are rejected with that rule

_For any_ valid conventional message `t: d`, each of these mutations is rejected with the named rule, and the rejection message contains the header, the expected format, and an example:

- uppercasing the first letter of `d` → `description-case`
- appending `.` → `description-period`
- replacing `d` with a case variant of a Forbidden_Description, or with `merge branch ` plus any suffix → `description-forbidden`
- inserting a non-empty line 2 → `blank-line`

**Validates: Requirements 3.6, 3.7, 3.8, 3.11, 3.13**

### Property 7: Modes differ exactly on autosquash headers

_For any_ message `m`, `validateCommitMessage(m, "local")` and `validateCommitMessage(m, "strict")` give the same verdict unless the header of `m` starts with `fixup! `, `squash! `, or `amend! `. For such headers, local accepts and strict rejects with rule `autosquash`, and the message contains `git rebase --autosquash develop`.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 8: History validator matches the reference model

_For any_ list of `CommitInfo` with generated parent counts (0 to 3) and messages drawn from both valid and invalid generators, `validateHistory(commits, "strict")` contains a `merge-commit` violation for exactly the commits with more than one parent. It also contains a message violation for exactly the commits where `validateCommitMessage(message, "strict")` rejects, and it preserves input order.

**Validates: Requirements 6.3, 6.4**

### Property 9: Tag names are accepted exactly for release tags

_For any_ string `name`, `validateTagName(name).ok` is true exactly when `name` starts with `v` and `parseSemver(name.slice(1))` is not null.

**Validates: Requirements 6.5**

### Property 10: Semver comparison matches tuple ordering

_For any_ Semvers `a` and `b`, `compareSemver(a, b)` equals the lexicographic comparison of `[a.major, a.minor, a.patch]` and `[b.major, b.minor, b.patch]`. It is also antisymmetric: `compareSemver(a, b) === -compareSemver(b, a)`.

**Validates: Requirements 9.10**

### Property 11: Release planner succeeds exactly when every precondition holds

_For any_ generated `ReleaseState`, `planRelease(state).ok` is true exactly when all of these hold:

- `requested` parses as a Semver
- `currentBranch` is `develop`
- `dirty` is false
- `originDevelopSha` equals `developSha`
- no release tag has a Semver greater than or equal to `requested`
- `mainIsAncestorOfDevelop` is true

When the plan fails, `error` names the first failing check in the order above. When it succeeds, `header` is `release(v<requested>)`, `tag` is `v<requested>`, and `allowEmpty` is true exactly when `packageVersion` equals `requested`.

**Validates: Requirements 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12**

### Property 12: Version setters change only the version fields

_For any_ JSON object containing a `version` string, and for lockfile-shaped objects also containing `packages[""].version`, and _for any_ Semver `v`, applying `setPackageVersion` or `setLockVersion` with `v` produces JSON. Parsed, it deep-equals the input with only those version fields replaced by `v`, and the text ends with `"\n"`.

**Validates: Requirements 9.1**

## Requirements Coverage

| Requirement | Covered by                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| 1.1–1.3     | Repository operation plan step 1; smoke checks                                                                    |
| 2.1–2.4     | `validateBranchName`; Property 1; examples                                                                        |
| 3.1–3.13    | `validateCommitMessage` rule order; Properties 2–6; examples and edge cases (3.5, 3.9, 3.10)                      |
| 4.1–4.3     | Autosquash rule; Property 7                                                                                       |
| 5.1–5.3     | `.husky/commit-msg`, `commit-msg.mts`; integration tests                                                          |
| 6.1–6.7     | `pre-push.mts`; Properties 8 and 9; integration tests                                                             |
| 7.1–7.4     | husky `prepare`, pinned devDependency; smoke checks                                                               |
| 8.1–8.9     | `ci.yml`, `check-pr.mts`; integration and static tests                                                            |
| 9.1–9.13    | `release-plan.mts`, `release.mts`; Properties 10–12; integration tests (9.2–9.5); executor failure example (9.13) |
| 10.1–10.8   | Documentation section; tooling branch commit 1 lands before tooling commits; smoke checks                         |
| 11.1–11.5   | Repository operation plan step 2; `check:pr` run over `main..develop`; GitHub issues                              |
| 12.1–12.3   | Repository operation plan step 4; smoke checks                                                                    |
