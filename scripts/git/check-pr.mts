// Pull request check used by CI and `npm run check:pr`.
//
//   node scripts/git/check-pr.mts --base-ref <branch> --head <sha-or-ref> --branch <head-branch-name>
//
// Validates the head branch name, requires the head to be rebased onto
// origin/<base-ref>, and checks every commit in origin/<base-ref>..<head> in
// Strict_Mode. All problems are collected and reported together.
//
// Values arrive from CI environment variables, so they are only ever passed to
// git as array arguments (no shell), and refs starting with `-` are refused so
// they cannot be read as git options.
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { GitError, git, gitOk, readCommits } from "./git.mts";
import {
  formatViolations,
  validateBranchName,
  validateHistory,
} from "./rules.mts";
import type { CommitInfo } from "./rules.mts";

export interface CheckPrDeps {
  /** Resolves `ref` to a commit SHA, or null when it does not name a commit. */
  revParse: (ref: string) => string | null;
  /** True when `ancestor` is an ancestor of (or equal to) `descendant`. */
  isAncestor: (ancestor: string, descendant: string) => boolean;
  /** Reads the commits selected by `range`, e.g. ["<base>..<head>"]. */
  readCommits: (range: string[]) => CommitInfo[];
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

export interface CheckPrArgs {
  baseRef: string;
  head: string;
  branch: string;
}

export const USAGE =
  "usage: node scripts/git/check-pr.mts --base-ref <branch> --head <sha-or-ref> --branch <head-branch-name>";

/** Raised by `parseCheckPrArgs` for missing, unknown, or unsafe arguments. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

/** Parses the CLI arguments (without the node and script entries). Throws UsageError. */
export function parseCheckPrArgs(args: string[]): CheckPrArgs {
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        "base-ref": { type: "string" },
        head: { type: "string" },
        branch: { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }

  const read = (name: string): string => {
    const value = values[name];
    if (typeof value !== "string" || value === "") {
      throw new UsageError(`missing required option --${name}`);
    }
    return value;
  };
  const baseRef = read("base-ref");
  const head = read("head");
  const branch = read("branch");

  for (const [name, value] of [
    ["base-ref", baseRef],
    ["head", head],
  ] as const) {
    if (value.startsWith("-")) {
      throw new UsageError(
        `--${name} must not start with "-": ${JSON.stringify(value)}`,
      );
    }
  }
  return { baseRef, head, branch };
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function describeError(error: unknown): string {
  if (error instanceof GitError) return `error: ${error.message}`;
  const reason = error instanceof Error ? error.message : String(error);
  return `error: git failed: ${reason}`;
}

function check(args: CheckPrArgs, deps: CheckPrDeps): number {
  const { baseRef, head, branch } = args;
  const baseName = `origin/${baseRef}`;
  const failures: string[] = [];

  const branchVerdict = validateBranchName(branch);
  if (!branchVerdict.ok) failures.push(branchVerdict.message);

  const baseSha = deps.revParse(`${baseName}^{commit}`);
  if (baseSha === null) {
    failures.push(
      `error: cannot resolve ${baseName} to a commit\n  fix: git fetch origin ${baseRef}`,
    );
  }
  const headSha = deps.revParse(`${head}^{commit}`);
  if (headSha === null) {
    failures.push(`error: cannot resolve ${JSON.stringify(head)} to a commit`);
  }

  let commitCount = 0;
  if (baseSha !== null && headSha !== null) {
    if (!deps.isAncestor(baseSha, headSha)) {
      failures.push(
        `error: branch is not rebased onto ${baseName}\n  fix: git fetch origin && git rebase ${baseName}`,
      );
    }
    const commits = deps.readCommits([`${baseSha}..${headSha}`]);
    commitCount = commits.length;
    const violations = validateHistory(commits, "strict");
    if (violations.length > 0) failures.push(formatViolations(violations));
  }

  if (failures.length > 0) {
    failures.push(
      `error: pull request check failed for ${JSON.stringify(branch)} (${plural(failures.length, "problem")})`,
    );
    deps.stderr(`${failures.join("\n\n")}\n`);
    return 1;
  }

  deps.stdout(
    `ok: ${branch} has ${plural(commitCount, "commit")} after ${baseName}, all valid\n`,
  );
  return 0;
}

/**
 * Runs the pull request check. `argv` is the full process argv.
 * Returns the exit code: 0 when valid, 1 on any problem or git failure,
 * 2 on a usage error.
 */
export function run(argv: string[], deps: CheckPrDeps): number {
  let args: CheckPrArgs;
  try {
    args = parseCheckPrArgs(argv.slice(2));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    deps.stderr(`error: ${reason}\n${USAGE}\n`);
    return 2;
  }

  try {
    return check(args, deps);
  } catch (error) {
    deps.stderr(`${describeError(error)}\n`);
    return 1;
  }
}

/** Real dependencies backed by git.mts in `cwd`. */
export function gitDeps(cwd: string): CheckPrDeps {
  return {
    revParse: (ref) => {
      try {
        return git(["rev-parse", "--verify", "--quiet", ref], { cwd });
      } catch (error) {
        // git ran and could not resolve the ref; anything else fails closed.
        if (error instanceof GitError && error.status !== null) return null;
        throw error;
      }
    },
    isAncestor: (ancestor, descendant) =>
      gitOk(["merge-base", "--is-ancestor", ancestor, descendant], { cwd }),
    readCommits: (range) => readCommits(range, cwd),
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
