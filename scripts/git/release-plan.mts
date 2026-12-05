/**
 * Pure release planning for `npm run release`. `planRelease` decides whether a
 * release may start; the version setters rewrite `package.json` and
 * `package-lock.json`. Nothing in this module touches git, the file system, or
 * the process.
 */
import { formatReleaseHeader } from "./rules.mts";
import { compareSemver, formatSemver, parseSemver } from "./semver.mts";
import type { Semver } from "./semver.mts";

/** Everything the planner needs, gathered by the caller before any write. */
export interface ReleaseState {
  /** The version argument, e.g. `0.1.0`. */
  requested: string | undefined;
  /** The current branch, or null when HEAD is detached. */
  currentBranch: string | null;
  /** True when `git status --porcelain` is not empty (includes untracked files). */
  dirty: boolean;
  developSha: string;
  /** `origin/develop` after `git fetch origin --tags`, or null if unknown. */
  originDevelopSha: string | null;
  /** Why `originDevelopSha` is null, for example the fetch error text. */
  fetchError?: string;
  /** `git tag --list`. Names that are not release tags are ignored. */
  tags: string[];
  /** The current `version` field of `package.json`. */
  packageVersion: string;
  mainIsAncestorOfDevelop: boolean;
}

/** Precondition failures, in the order they are checked. */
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
      /** True when package.json already has the version, so the commit is empty. */
      allowEmpty: boolean;
    }
  | { ok: false; error: ReleaseError; message: string };

function fail(error: ReleaseError, problem: string, fix?: string): ReleasePlan {
  const message =
    fix === undefined
      ? `error: ${problem}`
      : `error: ${problem}\n  fix: ${fix}`;
  return { ok: false, error, message };
}

/** Returns the highest release tag whose version is >= `requested`, or null. */
function highestBlockingTag(tags: string[], requested: Semver): string | null {
  let best: { name: string; version: Semver } | null = null;
  for (const name of tags) {
    if (!name.startsWith("v")) continue;
    const version = parseSemver(name.slice(1));
    if (version === null) continue;
    if (compareSemver(version, requested) < 0) continue;
    if (best === null || compareSemver(version, best.version) > 0) {
      best = { name, version };
    }
  }
  return best === null ? null : best.name;
}

export type ArgumentCheck =
  | { ok: true; version: Semver }
  | { ok: false; error: "argument"; message: string };

/**
 * Checks only the version argument (the first precondition). The release
 * script calls this before reading any repository state, so a bad argument
 * never triggers a fetch.
 */
export function checkReleaseArgument(
  requested: string | undefined,
): ArgumentCheck {
  const argumentError = (problem: string, fix: string): ArgumentCheck => ({
    ok: false,
    error: "argument",
    message: `error: ${problem}\n  fix: ${fix}`,
  });
  if (requested === undefined || requested.trim() === "") {
    return argumentError(
      "a release version is required.",
      "npm run release -- X.Y.Z",
    );
  }
  const version = parseSemver(requested);
  if (version === null) {
    const bare = requested.startsWith("v") ? requested.slice(1) : null;
    if (bare !== null && parseSemver(bare) !== null) {
      return argumentError(
        `"${requested}" is not a bare MAJOR.MINOR.PATCH version; drop the "v" prefix.`,
        `npm run release -- ${bare}`,
      );
    }
    return argumentError(
      `"${requested}" is not a MAJOR.MINOR.PATCH version without leading zeros.`,
      "npm run release -- X.Y.Z",
    );
  }
  return { ok: true, version };
}

/**
 * Checks the release preconditions in `ReleaseError` order and reports the
 * first one that fails. On success, returns the version, tag name, commit
 * header, and whether the release commit must be empty.
 */
export function planRelease(state: ReleaseState): ReleasePlan {
  // 1. argument
  const argument = checkReleaseArgument(state.requested);
  if (!argument.ok) return argument;
  const { version } = argument;

  // 2. branch
  if (state.currentBranch !== "develop") {
    const where =
      state.currentBranch === null
        ? "HEAD is detached"
        : `the current branch is "${state.currentBranch}"`;
    return fail(
      "branch",
      `releases are cut from develop, but ${where}.`,
      "git switch develop",
    );
  }

  // 3. dirty
  if (state.dirty) {
    return fail(
      "dirty",
      "the working tree has uncommitted or untracked changes.",
      "commit the changes, or run git stash --include-untracked",
    );
  }

  // 4. out-of-sync
  if (state.originDevelopSha === null) {
    const reason =
      state.fetchError === undefined || state.fetchError.trim() === ""
        ? ""
        : `: ${state.fetchError.trim()}`;
    return fail(
      "out-of-sync",
      `could not compare develop with origin/develop${reason}.`,
      "git fetch origin && git pull --ff-only",
    );
  }
  if (state.originDevelopSha !== state.developSha) {
    return fail(
      "out-of-sync",
      `develop (${state.developSha.slice(0, 7)}) differs from origin/develop (${state.originDevelopSha.slice(0, 7)}).`,
      "git pull --ff-only, or push develop first",
    );
  }

  // 5. version-not-greater
  const blocking = highestBlockingTag(state.tags, version);
  if (blocking !== null) {
    return fail(
      "version-not-greater",
      `${formatSemver(version)} is not greater than the existing release tag ${blocking}.`,
      "choose a version greater than the latest release tag",
    );
  }

  // 6. main-not-ancestor
  if (!state.mainIsAncestorOfDevelop) {
    return fail(
      "main-not-ancestor",
      "main is not an ancestor of develop, so it cannot be fast-forwarded.",
      "git rebase main develop, or investigate commits that are only on main",
    );
  }

  const formatted = formatSemver(version);
  return {
    ok: true,
    version,
    tag: `v${formatted}`,
    header: formatReleaseHeader(version),
    allowEmpty: state.packageVersion === formatted,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringify(obj: unknown): string {
  return JSON.stringify(obj, null, 2) + "\n";
}

/**
 * Sets the top-level `version` of a `package.json` text. Key order is kept, so
 * the diff only touches the version line.
 */
export function setPackageVersion(
  packageJsonText: string,
  version: string,
): string {
  const obj: unknown = JSON.parse(packageJsonText);
  if (!isRecord(obj)) throw new Error("package.json is not a JSON object");
  obj.version = version;
  return stringify(obj);
}

/**
 * Sets the top-level `version` and, when present, `packages[""].version` of a
 * `package-lock.json` text.
 */
export function setLockVersion(lockText: string, version: string): string {
  const obj: unknown = JSON.parse(lockText);
  if (!isRecord(obj)) throw new Error("package-lock.json is not a JSON object");
  obj.version = version;
  const packages = obj.packages;
  if (isRecord(packages) && isRecord(packages[""])) {
    packages[""].version = version;
  }
  return stringify(obj);
}
