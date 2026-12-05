# Git workflow

Keep a linear Git history that reads like a changelog.

## Branches

- `main` is for releases, `develop` is the integration branch. Branch from `develop`.
- One issue = one branch. Do not mix unrelated changes in the same branch.
- If an unrelated improvement is discovered, raise a separate issue instead of implementing it in the current branch.
- Name branches with one of these prefixes, then lowercase-hyphenated words:
  - `feature/` new features
  - `fix/` bug fixes
  - `chore/` maintenance (deps, config, tooling)
  - `docs/` documentation updates

## Documentation first

- Update `docs/requirements.md`, `docs/design.md`, and `docs/architecture.md` before implementation when applicable.

## Commits

- Use Conventional Commits: `<type>: <description>` in lowercase imperative mood. Types are `feat`, `fix`, `chore`, and `docs`.
- Each commit describes a delivered capability, not a development activity.
- Good:
  - `feat: add parameterized SQL generation`
  - `fix: prevent stale asset caching`
  - `chore: update compose configuration`
  - `docs: define parameter substitution`
- Avoid: `fix`, `update`, `cleanup`, `wip`, `misc changes`, `merge branch ...`, `merge pull request ...`

## Before a PR or merge

- Rebase onto the latest `develop` (or `main` for release work).
- Squash exploratory, WIP, and fixup commits so the history reads like a changelog.

## Merging

- Use fast-forward only, rebase and merge, or squash and merge.
- No merge commits unless explicitly requested.
- Promote `develop` to `main` with `git merge --ff-only develop`.

## Releases

- Mark a release with a `release(vMAJOR.MINOR.PATCH)` commit on `develop`, then fast-forward `main` to it.
- Tag it with an annotated semver tag `vMAJOR.MINOR.PATCH`.

## Enforcement and commands

The `commit-msg` and `pre-push` hooks and the CI workflow enforce these header rules:

- The header is `<type>: <description>` with no scope and no `!`, or exactly `release(vX.Y.Z)`.
- The header is at most 72 characters.
- The description starts with a lowercase letter or digit and has no trailing period.
- Line 2, if present, is blank.
- Git default headers starting with `Merge ` or `Revert "` are rejected. Reword them.
- `fixup!`, `squash!`, and `amend!` commits are allowed locally but rejected on push and in CI. Run `git rebase --autosquash develop` before pushing.
- Pushes and PRs containing merge commits are rejected.

Commands:

- `npm run release -- X.Y.Z` creates the release commit on `develop`, the annotated tag, and fast-forwards `main`. It prints the push commands and does not push.
- `npm run check:pr -- --base-ref develop --head HEAD --branch <name>` checks the branch name and every commit after `develop` the same way CI does.

Agent rules:

- Ask the owner before pushing, opening or merging PRs, or creating issues.
- Never rewrite `main` history.
- Never change git config.

See [CONTRIBUTING.md](../../CONTRIBUTING.md) for the full guide.
