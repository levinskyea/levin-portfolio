# Contributing

This repository uses a linear, changelog-style Git workflow. Git hooks check it locally and CI checks it again on every pull request.

Project documentation:

- [docs/requirements.md](docs/requirements.md): what the site must do
- [docs/design.md](docs/design.md): how it does it
- [docs/architecture.md](docs/architecture.md): system structure, build, deployment, tests, and Git tooling

## Setup

- Node 24 is required. The exact version is in `.nvmrc` (`nvm use`).
- `npm install` (or `npm ci`) installs the `commit-msg` and `pre-push` hooks through husky.
- Set `HUSKY=0` to skip hook installation, for example in CI or Docker builds.

The hooks run `node`, so GUI Git clients need `node` on their `PATH`.

## Branch model

| Branch    | Purpose                                                       |
| --------- | ------------------------------------------------------------- |
| `main`    | Releases only. It moves by fast-forward to `release(vX.Y.Z)`. |
| `develop` | Integration. All work branches start here and return here.    |

- Branch from `develop`.
- One issue = one branch.
- Found an unrelated improvement? Open a separate issue and branch for it.

```sh
git switch develop
git pull --rebase
git switch -c fix/contact-form-encoding
```

## Branch names

Branch names use a type prefix and lowercase, hyphenated words:

```
^(feature|fix|chore|docs)/[a-z0-9]+(-[a-z0-9]+)*$
```

| Valid                             | Invalid                  | Why                    |
| --------------------------------- | ------------------------ | ---------------------- |
| `feature/contact-form-validation` | `feature/ContactForm`    | uppercase              |
| `fix/stale-asset-cache`           | `fix/stale_asset_cache`  | underscore             |
| `chore/update-compose`            | `chore/update--compose`  | double hyphen          |
| `docs/parameter-substitution`     | `docs/params-`           | trailing hyphen        |
|                                   | `feat/new-hero`          | prefix is `feature/`   |

`main` and `develop` are also accepted, but you never push work to them directly.

## Documentation first

When a change affects behavior, design, or structure, update the matching document before the implementation, usually as the first commit on the branch:

- `docs/requirements.md` for new or changed behavior
- `docs/design.md` for design decisions
- `docs/architecture.md` for structure, build, deployment, or tooling

## Commit messages

```
<type>: <description>

<optional body>
```

- Types: `feat`, `fix`, `chore`, `docs`. No scopes (`feat(nav):`) and no `!`.
- The description starts with a lowercase letter, uses the imperative mood, and has no trailing period. Only the first letter must be lowercase, so acronyms later in the description are fine.
- The header is at most 72 characters.
- If there is a body, leave a blank line after the header.
- Each commit describes one delivered capability, so the history reads like a changelog.
- `release(vX.Y.Z)` is reserved for the release script.

Good:

```
feat: add parameterized SQL generation
fix: prevent stale asset caching
chore: update compose configuration
docs: define parameter substitution
```

Rejected:

```
fix                           no type prefix, description too vague
update                        same
cleanup, wip, misc changes    forbidden descriptions (also as "fix: wip")
fix: merge branch 'x'         forbidden description
fix: merge pull request #3    forbidden description
Feat: Add x.                  uppercase type, uppercase description, trailing period
feat(nav): x                  scopes are not allowed
feat!: x                      "!" is not allowed
feat:x                        missing space after the colon
```

The imperative mood ("add", not "added" or "adds") is checked in review, not by the hooks.

When a commit is rejected, the hook prints the header, the rule that failed, and an example. Git keeps your message in `.git/COMMIT_EDITMSG`, so you can fix it and retry:

```sh
git commit -e -F .git/COMMIT_EDITMSG
```

### Merge and Revert headers

Git's default `Merge ...` and `Revert "..."` headers are rejected.

Merge commits are not allowed at all. Rebase instead of merging or pulling with a merge:

```sh
git pull --rebase
git rebase origin/develop
```

A plain rebase drops merge commits and replays your own commits on top.

For a revert, reword the header to describe the change:

```sh
# Revert and commit with a valid header in one go
git revert --no-commit <sha>
git commit -m "fix: revert contact form autofocus"

# Or reword a revert you already committed (latest commit only)
git commit --amend -m "fix: revert contact form autofocus"
```

For older commits, use the fixup flow below.

## Fixups while you work

`fixup!`, `squash!`, and `amend!` commits are allowed locally so you can correct earlier commits as you go:

```sh
git commit --fixup <sha>
```

The pre-push hook and CI reject them, so fold them in before pushing:

```sh
git rebase --autosquash develop
```

Non-interactive `--autosquash` needs Git 2.44 or later. On older Git, use `git -c sequence.editor=: rebase -i --autosquash develop`.

## Before opening a pull request

1. Rebase onto the latest `develop` and fold in fixups:

   ```sh
   git fetch origin
   git rebase --autosquash origin/develop
   ```

2. Read `git log --oneline origin/develop..HEAD`. Every commit should be a meaningful, changelog-style entry. Squash WIP commits.
3. Run the checks:

   ```sh
   npm run lint
   npm run build
   npm test
   npm run check:pr -- --base-ref develop --head HEAD --branch <your-branch>
   ```

   `npm run test:routes` runs in CI on Linux. It is case-sensitive about routes, so results on Windows or macOS can differ.

4. Push:

   ```sh
   git push -u origin <your-branch>
   ```

   After rebasing a branch you already pushed, use `git push --force-with-lease`. Only do that on your own work branch, never on `develop` or `main`.

5. Open the pull request against `develop`:

   ```sh
   gh pr create --base develop
   ```

CI checks the branch name, checks that the branch is rebased on the latest base, validates every commit in strict mode, and runs lint, build, unit tests, and route tests.

## Merging

Allowed:

- Fast-forward
- Rebase and merge: `gh pr merge --rebase`
- Squash and merge: `gh pr merge --squash`

Never create merge commits (`gh pr merge --merge`).

## Releases

Releases are cut from `develop`:

```sh
git switch develop
git pull --rebase
npm run release -- X.Y.Z
```

The script:

1. Sets `version` in `package.json` and `package-lock.json`. If the version already matches, it makes an empty commit instead.
2. Commits `release(vX.Y.Z)` on `develop`.
3. Creates the annotated tag `vX.Y.Z`.
4. Fast-forwards `main` with `git merge --ff-only develop`.

It aborts before changing anything unless:

- `X.Y.Z` is a valid semver without leading zeros
- you are on `develop`
- the working tree is clean, with no untracked files
- `develop` equals `origin/develop` after a fetch
- `X.Y.Z` is greater than every existing release tag
- `main` is an ancestor of `develop`

If a step fails partway, the script lists the completed steps and the undo commands. It does not push. Review the result, then run the printed commands:

```sh
git push origin develop
git push origin main
git push origin vX.Y.Z
```

The pre-push hook only accepts tags named `vX.Y.Z`.

## Bypassing hooks

`git commit --no-verify` and `git push --no-verify` skip the local hooks. This is discouraged. CI enforces the same rules, so a bypassed problem still blocks the pull request.
