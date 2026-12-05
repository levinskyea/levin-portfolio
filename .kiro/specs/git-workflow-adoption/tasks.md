# Implementation Plan

## Overview

Tasks follow the repository operation plan in the design. First create `develop`. Then land the stability-audit work on `fix/portfolio-stability-audit`, build the workflow tooling on `chore/git-workflow` with its docs commit first, and cut `v0.1.0`.

Every push, PR creation, PR merge, and issue creation needs the owner's confirmation before it runs. Git config is never modified, and `main` history is never rewritten.

## Tasks

- [x] 1. Create the develop integration branch
  - Confirm `main` matches `origin/main`, then run `git switch -c develop main`. The uncommitted audit changes carry over unchanged.
  - After owner confirmation, run `git push -u origin develop` and check upstream tracking with `git branch -vv`.
  - Record the current `main` SHA (`7b0b287`) so later checks can confirm `main` history is unchanged.
  - _Requirements: 1.1, 1.2, 1.3_

- [x] 2. Land the stability-audit work
  - [x] 2.1 Create `fix/portfolio-stability-audit` and commit the audit changes in the planned order
    - Run `git switch -c fix/portfolio-stability-audit develop`.
    - Stage whole files by name, in the order of the design's audit commit table (8 commits, `docs: add portfolio stability audit spec` first). Use the exact headers from the table.
    - Leave `.kiro/specs/git-workflow-adoption/**` uncommitted.
    - Check each header by hand against the commit rules: allowed type, lowercase start, no trailing period, at most 72 characters.
    - _Requirements: 11.1, 11.2_
  - [x] 2.2 Verify the audit branch tip
    - Run `npm run lint`, `npm run build`, and `npm test`. All must pass.
    - Confirm `git status` shows only the untracked `git-workflow-adoption` spec.
    - _Requirements: 11.3_
  - [x] 2.3 Fast-forward develop to the audit branch
    - After owner confirmation, either:
      - run `git switch develop`, `git merge --ff-only fix/portfolio-stability-audit`, and `git push origin develop`, or
      - push the branch, open a PR to `develop` with `gh pr create`, and merge it with `gh pr merge --rebase`.
    - Check that `develop` has no merge commits: `git log --merges main..develop` is empty.
    - _Requirements: 11.4, 1.3_
  - [x] 2.4 Record the open audit items as GitHub issues
    - After owner confirmation, create "Upgrade Next.js to a patched major (15.5.24+)" and "Run Lighthouse/axe and assistive-technology review" with `gh issue create`, linking the audit spec's tasks 11 and 12.
    - If `gh` isn't available, give the owner the issue titles and bodies to create manually.
    - _Requirements: 11.5_

- [x] 3. Checkpoint: audit work integrated
  - Confirm `develop` contains the 8 audit commits on top of `main`, `main` is unchanged, and the working tree holds only the untracked new spec. Ask the owner if anything looks off.

- [x] 4. Write the workflow and project documentation (documentation first)
  - [x] 4.1 Create `chore/git-workflow` and write `docs/requirements.md`
    - Run `git switch -c chore/git-workflow develop`.
    - Write the portfolio's functional requirements (sections, routes and deep links, project pages, SEO, contact, theme) and non-functional requirements (accessibility, responsiveness, security, performance), based on the audit's expected behavior.
    - _Requirements: 10.1_
  - [x] 4.2 Write `docs/design.md`
    - Cover the section rewrites and `SECTIONS` drift guard, active-section state in `ScrollContext`, canonical metadata, the data-driven sitemap, `dynamicParams = false`, the `mailto` contact flow, `resolvedTheme` handling, and the responsive dashboard tabs.
    - _Requirements: 10.2_
  - [x] 4.3 Write `docs/architecture.md`
    - Cover the App Router structure, build and deployment (Vercel and the Docker standalone image), the test layout (`tests/unit`, `tests/routes`), and the Git tooling, including the rules-engine diagram from the design.
    - _Requirements: 10.3_
  - [x] 4.4 Write `CONTRIBUTING.md`
    - Cover:
      - branch model and naming
      - documentation-first updates
      - commit format with good and bad examples, and imperative mood as a review rule
      - the `fixup!` and `git rebase --autosquash develop` loop
      - merge strategies (`--rebase` or `--squash`, never `--merge`)
      - the release steps with `npm run release -- X.Y.Z`
      - the Node 24 requirement
      - the `--no-verify` policy
    - Explain that Git default `Merge` and `Revert` headers are rejected, and how to reword them (`git commit --amend`, `fix: revert <change>`).
    - _Requirements: 10.4, 10.5_
  - [x] 4.5 Add the Kiro steering file and README links
    - Create `.kiro/steering/git-workflow.md` without front matter, so it is always included. It holds the workflow rules plus the `npm run release` and `npm run check:pr` commands.
    - Add a "Contributing" section to `README.md` linking `CONTRIBUTING.md` and the three `docs/` files.
    - _Requirements: 10.6, 10.7_
  - [x] 4.6 Commit the documentation
    - Stage `docs/`, `CONTRIBUTING.md`, `README.md`, `.kiro/steering/git-workflow.md`, and `.kiro/specs/git-workflow-adoption/**`.
    - Commit as `docs: define git workflow and project documentation` before any tooling file exists.
    - _Requirements: 10.8_

- [x] 5. Implement the pure rules engine
  - [x] 5.1 Set up TypeScript for `scripts/`
    - Add `scripts/tsconfig.json` with `noEmit`, `strict`, `module`/`moduleResolution` `nodenext`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, and `types: ["node"]`.
    - Add `scripts` to the root `tsconfig.json` `exclude`.
    - Add `allowImportingTsExtensions: true` to `tests/tsconfig.json`.
    - Add the `typecheck:scripts` npm script.
    - Confirm `node` runs a sample `.mts` file without flags, and note whether an `ExperimentalWarning` appears.
    - _Requirements: 7.1_
  - [x] 5.2 Implement `scripts/git/semver.mts`
    - `parseSemver` rejects leading zeros, non-digits, and unsafe integers.
    - Add `formatSemver` and `compareSemver`.
    - _Requirements: 3.3, 9.6, 9.10_
  - [ ]\* 5.3 Write property test for semver ordering
    - **Property 10: Semver comparison matches tuple ordering**
    - **Validates: Requirements 9.10**
  - [x] 5.4 Implement the branch and tag validators in `scripts/git/rules.mts`
    - Add the `ALLOWED_TYPES`, `BRANCH_PREFIXES`, and `PROTECTED_BRANCHES` constants and the `Verdict` and `RuleId` types.
    - Add `validateBranchName` with a rejection message that includes the name, the prefixes, and `feature/contact-form-validation`.
    - Add `validateTagName`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 6.5_
  - [ ]\* 5.5 Write property test for the branch validator
    - **Property 1: Branch validator matches the reference model**
    - **Validates: Requirements 2.1, 2.3, 2.4**
  - [ ]\* 5.6 Write property test for tag names
    - **Property 9: Tag names are accepted exactly for release tags**
    - **Validates: Requirements 6.5**
  - [x] 5.7 Implement the commit message validator
    - Add `stripComments`, `validateCommitMessage(message, mode)` following the design's rule order, `formatReleaseHeader`, and `parseReleaseHeader`.
    - Rejections include the header, the failed rule, the expected format, and an example. The strict-mode autosquash rejection includes `git rebase --autosquash develop`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 4.1, 4.2, 4.3_
  - [ ]\* 5.8 Write property test for well-formed headers
    - **Property 2: Well-formed conventional headers are accepted**
    - **Validates: Requirements 3.2**
  - [ ]\* 5.9 Write property test for comment and body invariance
    - **Property 3: Comment lines and bodies do not change the verdict**
    - **Validates: Requirements 3.1, 3.12**
  - [ ]\* 5.10 Write property test for release header round trip
    - **Property 4: Release headers round-trip and are accepted**
    - **Validates: Requirements 3.3**
  - [ ]\* 5.11 Write property test for invalid types
    - **Property 5: Invalid types are rejected**
    - **Validates: Requirements 3.4**
  - [ ]\* 5.12 Write property test for single-rule mutations
    - **Property 6: Single-rule mutations of a valid message are rejected with that rule**
    - **Validates: Requirements 3.6, 3.7, 3.8, 3.11, 3.13**
  - [ ]\* 5.13 Write property test for local and strict modes
    - **Property 7: Modes differ exactly on autosquash headers**
    - **Validates: Requirements 4.1, 4.2, 4.3**
  - [ ]\* 5.14 Write example and edge-case tests for the commit validator
    - Cover:
      - `main` and `develop` accepted
      - `Merge branch 'x'`, `Merge pull request #1 from a/b`, and `Revert "feat: x"` rejected
      - 72-character header accepted and 73-character header rejected
      - `feat:` and `feat:  x` rejected with `description-empty`
      - an empty message rejected
    - _Requirements: 2.2, 3.5, 3.9, 3.10_
  - [x] 5.15 Implement `validateHistory` and `formatViolations`
    - Return one `merge-commit` violation for each multi-parent commit, plus each commit's message violation, in input order.
    - Format violations with the 7-character short SHA and the header.
    - _Requirements: 6.3, 6.4, 6.7_
  - [ ]\* 5.16 Write property test for the history validator
    - **Property 8: History validator matches the reference model**
    - **Validates: Requirements 6.3, 6.4**

- [x] 6. Wire the Git hooks
  - [x] 6.1 Implement `scripts/git/git.mts`
    - Add `git` and `gitOk` using `execFileSync("git", args)` with array arguments and utf8 output, raising `GitError` with the args and stderr.
    - Add the pure `parseLog` for `%H%x1f%P%x1f%B%x1e` output, and `readCommits`.
    - Add example tests for `parseLog` with multi-line bodies, root commits, and merge parents.
    - _Requirements: 6.2, 8.3_
  - [x] 6.2 Implement `scripts/git/commit-msg.mts`
    - Read the message file from `argv[2]` and validate it in Local_Mode.
    - On rejection, print to stderr and exit 1. On success, exit 0.
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 6.3 Implement `scripts/git/pre-push.mts`
    - Add the pure `parsePushLines` and `classify` (all-zero local SHA means delete).
    - Skip deletions and other refs.
    - For tags, run `validateTagName`.
    - For branches, run `validateBranchName` on the destination name, then `validateHistory` in Strict_Mode on `git log <localSha> --not --remotes`.
    - Collect every violation, print it, and exit 1 if there are any. A Git failure also exits 1.
    - Add example tests for `parsePushLines`, including deletion lines.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_
  - [x] 6.4 Install husky and add the hook files
    - Run `npm view husky version` to find the latest 9.x, then install it pinned exactly with `npm install --save-dev --save-exact husky@<version>`.
    - Add `"prepare": "husky"`.
    - Create `.husky/commit-msg` (`node scripts/git/commit-msg.mts "$1"`) and `.husky/pre-push` (`node scripts/git/pre-push.mts "$@"`). Add `--disable-warning=ExperimentalWarning` if 5.1 saw a warning.
    - Add `.gitattributes` with `.husky/* text eol=lf`.
    - Run `npm install` and confirm husky configured the repository's hooks path.
    - _Requirements: 7.1, 7.3, 7.4_
  - [ ]\* 6.5 Write integration tests for the commit-msg hook
    - In a temp repo, run `commit-msg.mts` with `process.execPath` on valid, invalid, and `fixup!` message files. Assert the exit codes and the stderr content.
    - _Requirements: 5.1, 5.2, 5.3_
  - [ ]\* 6.6 Write integration tests for the pre-push hook
    - Set up a temp repo with a bare `origin`, using `-c user.name/-c user.email` per command so no git config is touched.
    - Assert that:
      - commits already on the remote are ignored
      - a new invalid commit, a merge commit, a `fixup!` commit, an invalid destination branch name, and a non-release tag are each rejected and reported with the short SHA or ref
      - deletions are skipped
      - a valid push exits 0
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_
  - [x] 6.7 Commit the hook tooling
    - Run `npm run typecheck:scripts` and `npm test`.
    - Commit `scripts/git/{semver,rules,git,commit-msg,pre-push}.mts`, `scripts/tsconfig.json`, `.husky/*`, `.gitattributes`, `package.json`, `package-lock.json`, `tsconfig.json`, `tests/tsconfig.json`, and `tests/unit/git/*` as `chore: validate branch names and commit messages in git hooks`. The commit-msg hook now checks this commit.
    - _Requirements: 5.1, 7.1, 10.8_

- [x] 7. Checkpoint: hooks working locally
  - Confirm `npm test` and `npm run typecheck:scripts` pass.
  - Try `git commit --allow-empty -m "Update stuff"`. It must be rejected, and no commit should be created.
  - Ask the owner if anything looks off.

- [x] 8. Add the CI workflow
  - [x] 8.1 Implement `scripts/git/check-pr.mts`
    - Parse `--base-ref`, `--head`, and `--branch`, and resolve `origin/<base-ref>`.
    - Validate the branch name, check that the base is an ancestor of the head (failing with the exact rebase command if not), and validate `base..head` in Strict_Mode.
    - Report every failure and exit 1 if there was any.
    - Add the `check:pr` npm script.
    - _Requirements: 8.2, 8.3, 8.4_
  - [ ]\* 8.2 Write integration tests for `check-pr`
    - In a temp repo with a bare `origin`, cover a valid rebased branch, an invalid branch name, a branch that isn't rebased, a merge commit in range, a `fixup!` commit in range, and `develop` as the head for a base of `main`.
    - _Requirements: 8.2, 8.3, 8.4_
  - [x] 8.3 Write `.github/workflows/ci.yml` and `.nvmrc`
    - Add `.nvmrc` with `24.22.0`.
    - Look up the full commit SHAs for the current `actions/checkout` v4 and `actions/setup-node` v4 releases with `git ls-remote`. Pin them, with the version in a comment.
    - Follow the design's YAML:
      - triggers: pull requests to `develop`/`main` (opened, synchronize, reopened) and pushes to `develop`/`main`
      - `permissions: contents: read`
      - `HUSKY: "0"`
      - a `workflow` job that passes `BASE_REF`, `HEAD_REF`, and `HEAD_SHA` through `env`
      - a `build` job that runs lint, build, test, and test:routes on `ubuntu-latest`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9_
  - [ ]\* 8.4 Write static tests for the CI workflow file
    - Parse `ci.yml` as text or with a minimal YAML reader and assert:
      - every `uses:` ends in `@` plus 40 hex characters
      - `permissions` is only `contents: read`
      - `HUSKY` is `"0"`
      - no `run:` line contains `${{ github.head_ref }}` or `${{ github.base_ref }}`
    - _Requirements: 8.7, 8.8, 8.9_
  - [x] 8.5 Commit the CI tooling
    - Run `npm test`.
    - Commit `.github/workflows/ci.yml`, `.nvmrc`, `scripts/git/check-pr.mts`, `package.json`, and the tests as `chore: check pull requests in ci`.
    - _Requirements: 8.1_

- [x] 9. Add the release script
  - [x] 9.1 Implement `scripts/git/release-plan.mts`
    - Add the `ReleaseState` and `ReleasePlan` types.
    - Add `planRelease`, which checks argument, branch, dirty, out-of-sync, version-not-greater, and main-not-ancestor, in that order.
    - Add `setPackageVersion` and `setLockVersion`, which change only the version fields and keep 2-space JSON with a trailing newline.
    - _Requirements: 9.1, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12_
  - [ ]\* 9.2 Write property test for the release planner
    - **Property 11: Release planner succeeds exactly when every precondition holds**
    - **Validates: Requirements 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12**
  - [ ]\* 9.3 Write property test for the version setters
    - **Property 12: Version setters change only the version fields**
    - **Validates: Requirements 9.1**
  - [x] 9.4 Implement `scripts/release.mts`
    - Gather the state, running `git fetch origin --tags` first. A fetch failure counts as out-of-sync.
    - Plan the release, then run the steps with an injectable runner: write versions (unless `allowEmpty`), add and commit `release(vX.Y.Z)` (with `--allow-empty` when needed), create the annotated tag, then switch to `main`, `merge --ff-only develop`, and switch back to `develop`.
    - Print the three push commands without running them.
    - On a mid-run failure, print the completed steps and the undo commands in reverse order, then exit 1.
    - Add the `release` npm script.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.13_
  - [ ]\* 9.5 Write the executor failure test
    - Inject a runner that fails at each step in turn. Assert the reported completed steps, the undo commands in reverse order, and the exit status.
    - _Requirements: 9.13_
  - [ ]\* 9.6 Write the end-to-end release integration test
    - In a temp repo with a bare `origin` and synced `develop` and `main`, run `release.mts 0.2.0`. Assert:
      - `package.json` and `package-lock.json` are updated
      - the `release(v0.2.0)` commit exists and the annotated tag `v0.2.0` points to it with that message
      - `main` equals `develop`
      - the push commands are printed and the bare remote is unchanged
    - Repeat with the same version as `package.json` to check the empty-commit path.
    - Check that each failing precondition leaves the files and refs unchanged.
    - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12_
  - [x] 9.7 Commit the release tooling
    - Run `npm test` and `npm run typecheck:scripts`.
    - Commit `scripts/release.mts`, `scripts/git/release-plan.mts`, `package.json`, and the tests as `chore: add release script`.
    - _Requirements: 9.2_

- [x] 10. Checkpoint: full verification of the tooling branch
  - Run `npm run lint`, `npm run build`, `npm test`, and `npm run typecheck:scripts`. All must pass, and property tests must run with at least 100 iterations.
  - Run `docker build --target test .` to confirm `prepare: husky` doesn't break installs without `.git`.
  - Run `npm run check:pr -- --base-ref develop --head HEAD --branch chore/git-workflow` locally.
  - Ask the owner if anything looks off.
  - _Requirements: 7.2, 10.8_

- [x] 11. Integrate the tooling branch
  - [x] 11.1 Push the branch and open a PR
    - After owner confirmation, run `git push -u origin chore/git-workflow`. This runs the pre-push hook for real.
    - Open a PR to `develop` with `gh pr create`. The description summarizes the changes, testing, and the out-of-scope branch protection.
    - Confirm the `workflow` and `build` CI jobs pass.
    - _Requirements: 6.1, 6.2, 8.1, 8.5_
  - [x] 11.2 Merge and validate the whole new history
    - After owner confirmation, merge with `gh pr merge --rebase`, then update the local `develop` with `git pull --ff-only`.
    - Confirm the push-triggered build job ran on `develop`.
    - Run `npm run check:pr -- --base-ref main --head develop --branch develop`. All audit and tooling commits must pass Strict_Mode.
    - _Requirements: 8.6, 11.2, 12.1_

- [ ] 12. Cut the first release
  - [x] 12.1 Run the release script for 0.1.0
    - On a clean, synced `develop`, run `npm run release -- 0.1.0`.
    - Confirm the empty `release(v0.1.0)` commit, the annotated tag `v0.1.0`, and that `main` equals that commit. `7b0b287` must be an ancestor of `main`.
    - _Requirements: 12.1, 12.2, 1.3_
  - [-] 12.2 Publish the release
    - After owner confirmation, run the printed `git push origin develop`, `git push origin main`, and `git push origin v0.1.0`.
    - Confirm that `origin/main`, `origin/develop`, and the remote tag all point to the release commit.
    - _Requirements: 12.3_

## Notes

- Tasks marked `*` are optional tests. Properties 1 to 12 map one-to-one to tasks 5.5, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.16, 5.6, 5.3, 9.2, and 9.3. Each uses fast-check with `numRuns: 200`.
- The audit commits are made before the hooks exist. Task 11.2 checks them after the fact with `check:pr` over `main..develop`.
- Branch protection rules on GitHub are out of scope. CI reports failures, but GitHub only blocks merges once the owner marks the jobs as required.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["2.3"] },
    { "id": 4, "tasks": ["2.4"] },
    { "id": 5, "tasks": ["3"] },
    { "id": 6, "tasks": ["4.1"] },
    { "id": 7, "tasks": ["4.2", "4.3", "4.4", "4.5"] },
    { "id": 8, "tasks": ["4.6"] },
    { "id": 9, "tasks": ["5.1"] },
    { "id": 10, "tasks": ["5.2"] },
    { "id": 11, "tasks": ["5.3", "5.4"] },
    { "id": 12, "tasks": ["5.5", "5.6", "5.7"] },
    {
      "id": 13,
      "tasks": ["5.8", "5.9", "5.10", "5.11", "5.12", "5.13", "5.14", "5.15"]
    },
    { "id": 14, "tasks": ["5.16", "6.1", "6.2"] },
    { "id": 15, "tasks": ["6.3"] },
    { "id": 16, "tasks": ["6.4"] },
    { "id": 17, "tasks": ["6.5", "6.6"] },
    { "id": 18, "tasks": ["6.7"] },
    { "id": 19, "tasks": ["7"] },
    { "id": 20, "tasks": ["8.1", "8.3"] },
    { "id": 21, "tasks": ["8.2", "8.4"] },
    { "id": 22, "tasks": ["8.5"] },
    { "id": 23, "tasks": ["9.1"] },
    { "id": 24, "tasks": ["9.2", "9.3", "9.4"] },
    { "id": 25, "tasks": ["9.5", "9.6"] },
    { "id": 26, "tasks": ["9.7"] },
    { "id": 27, "tasks": ["10"] },
    { "id": 28, "tasks": ["11.1"] },
    { "id": 29, "tasks": ["11.2"] },
    { "id": 30, "tasks": ["12.1"] },
    { "id": 31, "tasks": ["12.2"] }
  ]
}
```
