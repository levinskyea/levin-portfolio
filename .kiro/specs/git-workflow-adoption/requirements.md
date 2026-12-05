# Requirements Document

## Introduction

This feature adopts a linear, changelog-style Git workflow in the `levin-portfolio` repository. Today the repository has only `main`, free-form commit messages, no `docs/` folder, no CI, no tags, and a large set of uncommitted changes from the portfolio-stability-audit work.

The feature delivers:

- A `develop` integration branch next to the `main` release branch.
- Project documentation (`docs/requirements.md`, `docs/design.md`, `docs/architecture.md`), a contributing guide, and a Kiro steering file that state the workflow.
- Local enforcement through Git hooks that validate branch names and Conventional Commit messages.
- GitHub Actions checks that validate pull requests (branch name, commit messages, linear history) and run lint, build, and tests.
- A release script that creates the `release(vX.Y.Z)` commit, the annotated tag, and the fast-forward of `main`.
- Landing the uncommitted stability-audit work through the new workflow, then cutting the first release, `v0.1.0`.

Out of scope: rewriting existing `main` history, configuring GitHub branch protection rules, and the open audit items (Next.js major upgrade, Lighthouse/assistive-technology review).

## Glossary

- **Repository**: The `levin-portfolio` Git repository, with remote `origin` on GitHub.
- **Release_Branch**: The `main` branch. It only receives fast-forwards to release commits.
- **Integration_Branch**: The `develop` branch. Work_Branches are created from it and integrated back into it.
- **Protected_Branch**: Either the Release_Branch or the Integration_Branch.
- **Work_Branch**: Any branch other than a Protected_Branch, used for exactly one issue.
- **Branch_Name_Pattern**: The regular expression `^(feature|fix|chore|docs)/[a-z0-9]+(-[a-z0-9]+)*$`.
- **Allowed_Type**: One of the commit types `feat`, `fix`, `chore`, `docs`.
- **Commit_Header**: The first line of a commit message, after lines starting with `#` are removed.
- **Commit_Description**: The text of a Commit_Header after the `<type>: ` prefix.
- **Release_Header**: A Commit_Header of the exact form `release(vMAJOR.MINOR.PATCH)`, where each part is a non-negative integer without leading zeros.
- **Semver**: A version string `MAJOR.MINOR.PATCH` where each part is a non-negative integer without leading zeros.
- **Release_Tag**: An annotated Git tag named `v` followed by a Semver.
- **Autosquash_Commit**: A commit whose Commit_Header starts with `fixup! `, `squash! `, or `amend! `.
- **Forbidden_Description**: A Commit_Description that, compared case-insensitively, equals `fix`, `update`, `cleanup`, `wip`, or `misc changes`, or starts with `merge branch` or `merge pull request`.
- **Merge_Commit**: A commit with more than one parent.
- **Local_Mode**: Validation mode used while committing; Autosquash_Commits are allowed.
- **Strict_Mode**: Validation mode used for pushes and pull requests; Autosquash_Commits are rejected.
- **Branch_Validator**: The module that checks a branch name against the workflow rules.
- **Commit_Validator**: The module that checks a commit message against the workflow rules.
- **History_Validator**: The module that checks a range of commits for valid messages and absence of Merge_Commits.
- **Commit_Msg_Hook**: The Git `commit-msg` hook installed in the Repository.
- **Pre_Push_Hook**: The Git `pre-push` hook installed in the Repository.
- **Hook_Installer**: The mechanism that installs the Commit_Msg_Hook and Pre_Push_Hook during `npm install` or `npm ci`.
- **CI_Workflow**: The GitHub Actions workflow defined in the Repository.
- **Release_Script**: The `npm run release` command that performs a release.
- **Contributing_Guide**: The `CONTRIBUTING.md` file at the Repository root.
- **Workflow_Steering**: The Kiro steering file `.kiro/steering/git-workflow.md`.
- **Project_Docs**: The files `docs/requirements.md`, `docs/design.md`, and `docs/architecture.md`.
- **Audit_Changes**: The uncommitted working-tree changes produced by the portfolio-stability-audit spec, including its spec files.

## Requirements

### Requirement 1: Branch model

**User Story:** As the repository owner, I want separate release and integration branches, so that `main` only moves when I cut a release.

#### Acceptance Criteria

1. THE Repository SHALL contain an Integration_Branch created from the current tip of the Release_Branch.
2. WHEN the Integration_Branch is created, THE Repository SHALL publish it to `origin` with upstream tracking configured.
3. THE Repository SHALL keep the existing Release_Branch history unchanged, with no rewritten or force-pushed commits.

### Requirement 2: Branch name validation

**User Story:** As a contributor, I want branch names checked automatically, so that every branch maps clearly to one type of change.

#### Acceptance Criteria

1. WHEN the Branch_Validator receives a name that matches the Branch_Name_Pattern, THE Branch_Validator SHALL accept the name.
2. WHEN the Branch_Validator receives the name `main` or `develop`, THE Branch_Validator SHALL accept the name.
3. IF the Branch_Validator receives a name that is neither a Protected_Branch name nor a match for the Branch_Name_Pattern, THEN THE Branch_Validator SHALL reject the name.
4. IF the Branch_Validator rejects a name, THEN THE Branch_Validator SHALL report the rejected name, the allowed prefixes, and an example of a valid name.

### Requirement 3: Commit message validation

**User Story:** As the repository owner, I want commit messages to follow Conventional Commits, so that the history reads like a changelog.

#### Acceptance Criteria

1. THE Commit_Validator SHALL remove lines starting with `#` before validating a commit message.
2. WHEN the Commit_Header has the form `<type>: <description>` with an Allowed_Type, a single space after the colon, and a Commit_Description that satisfies criteria 3.4 through 3.8, THE Commit_Validator SHALL accept the message.
3. WHEN the Commit_Header is a Release_Header, THE Commit_Validator SHALL accept the message.
4. IF the Commit_Header does not start with an Allowed_Type followed by `: `, and is not a Release_Header or an Autosquash_Commit header, THEN THE Commit_Validator SHALL reject the message.
5. IF the Commit_Description is empty or starts with whitespace, THEN THE Commit_Validator SHALL reject the message.
6. IF the Commit_Description starts with an uppercase letter, THEN THE Commit_Validator SHALL reject the message.
7. IF the Commit_Description ends with a period, THEN THE Commit_Validator SHALL reject the message.
8. IF the Commit_Description is a Forbidden_Description, THEN THE Commit_Validator SHALL reject the message.
9. IF the Commit_Header starts with `Merge ` or `Revert "`, THEN THE Commit_Validator SHALL reject the message.
10. IF the Commit_Header is longer than 72 characters, THEN THE Commit_Validator SHALL reject the message.
11. IF the commit message has a second line that is not empty, THEN THE Commit_Validator SHALL reject the message.
12. WHEN the commit message has a body separated from the Commit_Header by an empty line, THE Commit_Validator SHALL validate only the Commit_Header.
13. IF the Commit_Validator rejects a message, THEN THE Commit_Validator SHALL report the rejected Commit_Header, the specific rule that failed, and the expected format with an example.

### Requirement 4: Autosquash commits

**User Story:** As a contributor, I want to use `fixup!` commits while working, so that I can squash them before opening a pull request.

#### Acceptance Criteria

1. WHILE the Commit_Validator runs in Local_Mode, WHEN the Commit_Header starts with `fixup! `, `squash! `, or `amend! `, THE Commit_Validator SHALL accept the message.
2. WHILE the Commit_Validator runs in Strict_Mode, IF the Commit_Header starts with `fixup! `, `squash! `, or `amend! `, THEN THE Commit_Validator SHALL reject the message.
3. IF the Commit_Validator rejects an Autosquash_Commit in Strict_Mode, THEN THE Commit_Validator SHALL report the command `git rebase --autosquash develop` as the fix.

### Requirement 5: Commit-msg hook

**User Story:** As a contributor, I want invalid commit messages blocked at commit time, so that I fix them before they reach the remote.

#### Acceptance Criteria

1. WHEN a commit is created in the Repository, THE Commit_Msg_Hook SHALL validate the commit message with the Commit_Validator in Local_Mode.
2. IF the Commit_Validator rejects the message, THEN THE Commit_Msg_Hook SHALL exit with a non-zero status so that Git aborts the commit.
3. WHEN the Commit_Validator accepts the message, THE Commit_Msg_Hook SHALL exit with status zero.

### Requirement 6: Pre-push hook

**User Story:** As a contributor, I want pushes checked against the workflow, so that the remote only receives clean, linear history.

#### Acceptance Criteria

1. WHEN a branch ref is pushed, THE Pre_Push_Hook SHALL validate the destination branch name on the remote with the Branch_Validator.
2. WHEN a branch ref is pushed, THE Pre_Push_Hook SHALL validate, with the History_Validator in Strict_Mode, every commit in the pushed ref that is not reachable from any remote-tracking ref.
3. IF any commit validated by the Pre_Push_Hook is a Merge_Commit, THEN THE Pre_Push_Hook SHALL reject the push.
4. IF any commit validated by the Pre_Push_Hook has a message rejected by the Commit_Validator, THEN THE Pre_Push_Hook SHALL reject the push.
5. IF a tag ref is pushed whose name is not a Release_Tag name, THEN THE Pre_Push_Hook SHALL reject the push.
6. WHEN a pushed ref deletes a remote ref, THE Pre_Push_Hook SHALL skip validation for that ref.
7. IF the Pre_Push_Hook rejects a push, THEN THE Pre_Push_Hook SHALL report each offending ref or commit (abbreviated hash and Commit_Header) with the failed rule, and exit with a non-zero status.

### Requirement 7: Hook installation

**User Story:** As a contributor, I want hooks installed automatically, so that I do not have to configure Git by hand.

#### Acceptance Criteria

1. WHEN `npm install` or `npm ci` runs inside a Git working tree, THE Hook_Installer SHALL install the Commit_Msg_Hook and the Pre_Push_Hook.
2. IF `npm install` or `npm ci` runs outside a Git working tree, THEN THE Hook_Installer SHALL complete without failing the install.
3. WHERE the environment variable `HUSKY` is set to `0`, THE Hook_Installer SHALL skip hook installation.
4. THE Hook_Installer SHALL be added as a development dependency pinned to an exact version.

### Requirement 8: Continuous integration checks

**User Story:** As the repository owner, I want pull requests checked in CI, so that only valid, rebased, passing work reaches `develop` and `main`.

#### Acceptance Criteria

1. WHEN a pull request targeting the Integration_Branch or the Release_Branch is opened, synchronized, or reopened, THE CI_Workflow SHALL run the workflow checks and the build checks.
2. WHEN the CI_Workflow runs the workflow checks, THE CI_Workflow SHALL validate the pull request head branch name with the Branch_Validator.
3. WHEN the CI_Workflow runs the workflow checks, THE CI_Workflow SHALL validate every commit between the pull request base tip and head with the History_Validator in Strict_Mode.
4. IF the pull request base tip is not an ancestor of the pull request head, THEN THE CI_Workflow SHALL fail with an instruction to rebase onto the base branch.
5. WHEN the CI_Workflow runs the build checks, THE CI_Workflow SHALL run `npm run lint`, `npm run build`, `npm test`, and `npm run test:routes` on a Linux runner.
6. WHEN commits are pushed to the Integration_Branch or the Release_Branch, THE CI_Workflow SHALL run the build checks.
7. THE CI_Workflow SHALL reference every third-party action by a full commit SHA.
8. THE CI_Workflow SHALL grant the workflow token read-only access to repository contents and no other permissions.
9. WHILE the CI_Workflow runs, THE CI_Workflow SHALL set `HUSKY` to `0`.

### Requirement 9: Release script

**User Story:** As the repository owner, I want one command to cut a release, so that every release follows the same steps.

#### Acceptance Criteria

1. WHEN the Release_Script is run with a Semver argument and all preconditions in criteria 9.6 through 9.11 hold, THE Release_Script SHALL set the `version` field in `package.json` and `package-lock.json` to that Semver.
2. WHEN the Release_Script has updated the version, THE Release_Script SHALL create a commit on the Integration_Branch with the Release_Header for that Semver.
3. WHEN the release commit exists, THE Release_Script SHALL create a Release_Tag for that Semver on the release commit, with an annotation message equal to the Release_Header.
4. WHEN the Release_Tag exists, THE Release_Script SHALL fast-forward the Release_Branch to the release commit using `git merge --ff-only`.
5. WHEN the Release_Script completes, THE Release_Script SHALL print the push commands for the Integration_Branch, the Release_Branch, and the Release_Tag without running them.
6. IF the argument is missing or is not a Semver, THEN THE Release_Script SHALL abort before changing any file or ref.
7. IF the current branch is not the Integration_Branch, THEN THE Release_Script SHALL abort before changing any file or ref.
8. IF the working tree has uncommitted or untracked changes, THEN THE Release_Script SHALL abort before changing any file or ref.
9. IF the local Integration_Branch tip differs from `origin/develop` after a fetch, THEN THE Release_Script SHALL abort before changing any file or ref.
10. IF a Release_Tag exists whose Semver is greater than or equal to the requested Semver, THEN THE Release_Script SHALL abort before changing any file or ref.
11. IF the Release_Branch tip is not an ancestor of the Integration_Branch tip, THEN THE Release_Script SHALL abort before changing any file or ref.
12. WHEN the requested Semver already equals the `version` field in `package.json`, THE Release_Script SHALL create the release commit as an empty commit.
13. IF a Git command fails after the Release_Script has changed a file or ref, THEN THE Release_Script SHALL stop and report the completed steps and the commands needed to recover.

### Requirement 10: Workflow documentation

**User Story:** As a contributor, I want the workflow and the project written down, so that I can follow the rules without guessing.

#### Acceptance Criteria

1. THE Repository SHALL contain `docs/requirements.md` describing the functional and non-functional requirements of the portfolio site.
2. THE Repository SHALL contain `docs/design.md` describing the design of the portfolio site, including the routing, navigation state, SEO, and contact form decisions from the stability audit.
3. THE Repository SHALL contain `docs/architecture.md` describing the system structure, build and deployment path, test layout, and the Git workflow tooling.
4. THE Contributing_Guide SHALL document branch naming, Conventional Commit format, documentation-first updates, rebasing and squashing before a pull request, allowed merge strategies, and the release procedure.
5. THE Contributing_Guide SHALL state that commits with Git default `Merge` or `Revert` headers are rejected and show how to reword them.
6. THE Workflow_Steering SHALL contain the Git workflow rules and SHALL be included in every Kiro interaction.
7. THE `README.md` SHALL link to the Contributing_Guide and the Project_Docs.
8. WHEN the workflow tooling is implemented on its Work_Branch, THE Repository SHALL contain a commit adding the Project_Docs, the Contributing_Guide, and the Workflow_Steering before any commit adding tooling.

### Requirement 11: Landing the audit work

**User Story:** As the repository owner, I want the finished stability-audit work committed through the new workflow, so that it is the first change integrated into `develop`.

#### Acceptance Criteria

1. THE Audit_Changes SHALL be committed on the Work_Branch `fix/portfolio-stability-audit` created from the Integration_Branch.
2. THE Audit_Changes SHALL be split into commits grouped by delivered capability, each with a Commit_Header accepted by the Commit_Validator in Strict_Mode.
3. WHEN the Audit_Changes are committed, THE Repository SHALL pass `npm run lint`, `npm run build`, and `npm test` on the Work_Branch tip.
4. WHEN the Audit_Changes pass verification, THE Integration_Branch SHALL be advanced to the Work_Branch tip by fast-forward.
5. THE open audit items (the Next.js major upgrade and the Lighthouse and assistive-technology review) SHALL be recorded as separate GitHub issues and SHALL NOT be implemented on this Work_Branch.

### Requirement 12: First release

**User Story:** As the repository owner, I want to cut `v0.1.0` once the workflow is in place, so that `main` and the tags start following the release process.

#### Acceptance Criteria

1. WHEN the audit Work_Branch and the workflow tooling Work_Branch are both integrated into the Integration_Branch, THE Repository SHALL be released with the Release_Script using the Semver `0.1.0`.
2. WHEN the release completes, THE Release_Branch tip SHALL equal the `release(v0.1.0)` commit on the Integration_Branch.
3. WHEN the owner confirms publication, THE Repository SHALL push the Integration_Branch, the Release_Branch, and the Release_Tag `v0.1.0` to `origin`.
