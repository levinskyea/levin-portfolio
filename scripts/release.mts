// Release script behind `npm run release -- X.Y.Z`.
//
// On a clean `develop` that matches `origin/develop`, it:
//   1. sets the version in package.json and package-lock.json (skipped when unchanged),
//   2. commits `release(vX.Y.Z)` on develop (an empty commit when the version is unchanged),
//   3. creates the annotated tag vX.Y.Z,
//   4. fast-forwards main to the release commit.
// It then prints the push commands without running them. Pushing stays an
// explicit owner action.
//
// Every precondition is checked before the first write. If a step fails after
// that, the script stops, lists the completed steps, and prints the undo
// commands in reverse order. It never rolls back on its own and never pushes.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { GitError, git, gitOk } from "./git/git.mts";
import {
  checkReleaseArgument,
  planRelease,
  setLockVersion,
  setPackageVersion,
} from "./git/release-plan.mts";
import type { ReleaseState } from "./git/release-plan.mts";

const PACKAGE_JSON = "package.json";
const PACKAGE_LOCK = "package-lock.json";

export interface ReleaseDeps {
  /** Reads the repository state for the planner. May run `git fetch`. Throws on unresolvable refs. */
  readState: (requested: string) => ReleaseState;
  /** Reads a file relative to the repository root. */
  readFile: (path: string) => string;
  /** Writes a file relative to the repository root. */
  writeFile: (path: string, text: string) => void;
  /** Runs `git <args>` and returns trimmed stdout. Throws on failure. */
  exec: (args: string[]) => string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

interface Step {
  name: string;
  description: string;
  /** Command that reverses this step. */
  undo: string;
  /**
   * True when the step can fail halfway (for example after one of two
   * writes), so its undo is also listed when the step itself fails. The undo
   * commands of these steps are safe to run on a partial result.
   */
  undoIfFailed: boolean;
  action: () => void;
}

function reasonOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function short(sha: string): string {
  return sha.slice(0, 7);
}

function formatFailure(
  failed: Step,
  error: unknown,
  completed: Step[],
): string {
  const lines = [
    `error: release failed at step ${failed.name}: ${reasonOf(error)}`,
  ];

  lines.push("", "completed steps:");
  if (completed.length === 0) lines.push("  (none)");
  for (const step of completed)
    lines.push(`  - ${step.name}: ${step.description}`);

  const toUndo = failed.undoIfFailed ? [...completed, failed] : [...completed];
  if (toUndo.length === 0) {
    lines.push("", "nothing was changed.");
  } else {
    lines.push("", "to recover, run these commands in order:");
    for (const step of toUndo.reverse()) lines.push(`  ${step.undo}`);
  }
  lines.push("", "nothing was pushed.");
  return `${lines.join("\n")}\n`;
}

/**
 * Runs the release. `argv` is the full process argv; the version is argv[2].
 * Returns the exit code: 0 on success, 1 on any precondition or step failure.
 */
export function run(argv: string[], deps: ReleaseDeps): number {
  const requested = argv[2];

  // Validate the argument before touching the repository, so a bad argument
  // never triggers a fetch.
  const argument = checkReleaseArgument(requested);
  if (!argument.ok) {
    deps.stderr(`${argument.message}\n`);
    return 1;
  }

  let state: ReleaseState;
  try {
    state = deps.readState(requested as string);
  } catch (error) {
    deps.stderr(`error: cannot read repository state: ${reasonOf(error)}\n`);
    return 1;
  }

  const plan = planRelease(state);
  if (!plan.ok) {
    deps.stderr(`${plan.message}\n`);
    return 1;
  }

  const version = plan.tag.slice(1);
  // After the fast-forward, main points at the release commit.
  let mainSha = "";

  // Read-only, so a failure here still means nothing has changed.
  let oldMain: string;
  try {
    oldMain = deps.exec(["rev-parse", "--verify", "main^{commit}"]);
  } catch (error) {
    deps.stderr(`error: cannot resolve main: ${reasonOf(error)}\n`);
    return 1;
  }

  const steps: Step[] = [];
  if (!plan.allowEmpty) {
    steps.push({
      name: "update-versions",
      description: `set version ${version} in ${PACKAGE_JSON} and ${PACKAGE_LOCK}`,
      undo: `git restore --staged --worktree ${PACKAGE_JSON} ${PACKAGE_LOCK}`,
      undoIfFailed: true,
      action: () => {
        // Read and rewrite both files before the first write, so a bad file
        // fails the step with nothing written.
        const pkg = setPackageVersion(deps.readFile(PACKAGE_JSON), version);
        const lock = setLockVersion(deps.readFile(PACKAGE_LOCK), version);
        deps.writeFile(PACKAGE_JSON, pkg);
        deps.writeFile(PACKAGE_LOCK, lock);
        deps.exec(["add", "--", PACKAGE_JSON, PACKAGE_LOCK]);
      },
    });
  }
  steps.push({
    name: "commit",
    description: `commit ${plan.header} on develop`,
    undo: "git reset --soft HEAD~1",
    undoIfFailed: false,
    action: () => {
      const args = ["commit", "-m", plan.header];
      if (plan.allowEmpty) args.splice(1, 0, "--allow-empty");
      deps.exec(args);
    },
  });
  steps.push({
    name: "tag",
    description: `create annotated tag ${plan.tag}`,
    undo: `git tag -d ${plan.tag}`,
    undoIfFailed: false,
    action: () => {
      deps.exec(["tag", "-a", plan.tag, "-m", plan.header]);
    },
  });

  steps.push({
    name: "fast-forward-main",
    description: `fast-forward main from ${short(oldMain)} to the release commit`,
    // Safe after a partial run: resetting main to its old SHA is a no-op when
    // the merge never happened.
    undo: `git switch main && git reset --keep ${oldMain} && git switch develop`,
    undoIfFailed: true,
    action: () => {
      deps.exec(["switch", "main"]);
      deps.exec(["merge", "--ff-only", "develop"]);
      deps.exec(["switch", "develop"]);
      mainSha = deps.exec(["rev-parse", "main"]);
    },
  });

  const completed: Step[] = [];
  for (const step of steps) {
    try {
      step.action();
    } catch (error) {
      deps.stderr(formatFailure(step, error, completed));
      return 1;
    }
    completed.push(step);
  }

  deps.stdout(
    [
      `ok: released ${plan.tag}`,
      `  commit: ${short(mainSha)} ${plan.header} on develop${plan.allowEmpty ? " (empty, version unchanged)" : ""}`,
      `  tag:    ${plan.tag} (annotated)`,
      `  main:   fast-forwarded to ${short(mainSha)}`,
      "",
      "nothing was pushed. To publish the release, run:",
      "  git push origin develop",
      "  git push origin main",
      `  git push origin ${plan.tag}`,
      "",
    ].join("\n"),
  );
  return 0;
}

/** Resolves `ref` to a commit SHA, or null when git ran and could not resolve it. */
function revParse(ref: string, cwd: string): string | null {
  try {
    return git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
      cwd,
    });
  } catch (error) {
    if (error instanceof GitError && error.status !== null) return null;
    throw error;
  }
}

/** Reads the planner input. Read-only apart from `git fetch origin --tags`. */
export function readGitState(requested: string, cwd: string): ReleaseState {
  let currentBranch: string | null;
  try {
    currentBranch = git(["symbolic-ref", "--quiet", "--short", "HEAD"], {
      cwd,
    });
  } catch (error) {
    if (!(error instanceof GitError && error.status !== null)) throw error;
    currentBranch = null;
  }

  const dirty = git(["status", "--porcelain"], { cwd }) !== "";

  let fetchError: string | undefined;
  try {
    git(["fetch", "origin", "--tags"], { cwd });
  } catch (error) {
    fetchError = reasonOf(error);
  }

  const developSha = revParse("develop", cwd);
  if (developSha === null) throw new Error("cannot resolve branch develop");
  if (revParse("main", cwd) === null)
    throw new Error("cannot resolve branch main");
  const originDevelopSha =
    fetchError === undefined ? revParse("origin/develop", cwd) : null;

  const tags = git(["tag", "--list"], { cwd })
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

  const pkg: unknown = JSON.parse(
    readFileSync(join(cwd, PACKAGE_JSON), "utf8"),
  );
  const packageVersion =
    typeof pkg === "object" && pkg !== null && "version" in pkg
      ? pkg.version
      : undefined;
  if (typeof packageVersion !== "string") {
    throw new Error(`${PACKAGE_JSON} has no string "version" field`);
  }

  return {
    requested,
    currentBranch,
    dirty,
    developSha,
    originDevelopSha,
    ...(fetchError === undefined ? {} : { fetchError }),
    tags,
    packageVersion,
    mainIsAncestorOfDevelop: gitOk(
      ["merge-base", "--is-ancestor", "main", "develop"],
      { cwd },
    ),
  };
}

/** Real dependencies backed by git and the file system in `cwd`. */
export function gitDeps(cwd: string): ReleaseDeps {
  return {
    readState: (requested) => readGitState(requested, cwd),
    readFile: (path) => readFileSync(join(cwd, path), "utf8"),
    writeFile: (path, text) => writeFileSync(join(cwd, path), text, "utf8"),
    exec: (args) => git(args, { cwd }),
    stdout: (text) => {
      process.stdout.write(text);
    },
    stderr: (text) => {
      process.stderr.write(text);
    },
  };
}

function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  process.exitCode = run(process.argv, gitDeps(process.cwd()));
}
