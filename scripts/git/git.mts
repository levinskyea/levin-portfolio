// Thin wrapper around the git CLI. Arguments are always passed as an array to
// execFileSync/spawnSync, so branch names and messages never go through a shell.
import { execFileSync, spawnSync } from "node:child_process";
import type { CommitInfo } from "./rules.mts";

const MAX_BUFFER = 64 * 1024 * 1024;

/** Log format: sha, parents, raw body; fields split by \x1f, records by \x1e. */
const LOG_FORMAT = "--format=%H%x1f%P%x1f%B%x1e";

export interface GitOptions {
  cwd?: string;
  input?: string;
}

/** Raised when a git command cannot be started or exits non-zero. */
export class GitError extends Error {
  readonly args: string[];
  readonly stderr: string;
  readonly status: number | null;

  constructor(
    message: string,
    args: string[],
    stderr: string,
    status: number | null,
  ) {
    super(message);
    this.name = "GitError";
    this.args = args;
    this.stderr = stderr;
    this.status = status;
  }
}

/** Removes trailing line endings only; leading and inner whitespace is kept. */
function trimTrailingNewlines(text: string): string {
  return text.replace(/(?:\r?\n)+$/, "");
}

function toText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Buffer.isBuffer(value)) return value.toString("utf8");
  return "";
}

/** Runs `git <args>` and returns stdout without trailing newlines. Throws GitError. */
export function git(args: string[], options: GitOptions = {}): string {
  try {
    const stdout = execFileSync("git", args, {
      encoding: "utf8",
      cwd: options.cwd,
      input: options.input,
      stdio: ["pipe", "pipe", "pipe"],
      maxBuffer: MAX_BUFFER,
    });
    return trimTrailingNewlines(stdout);
  } catch (error) {
    const err = error as NodeJS.ErrnoException & {
      stderr?: unknown;
      status?: number | null;
    };
    const command = ["git", ...args].join(" ");
    if (err.code === "ENOENT") {
      throw new GitError(
        `git failed: ${command}: git executable not found on PATH`,
        args,
        "",
        null,
      );
    }
    const stderr = toText(err.stderr).trim();
    const detail = stderr || err.message;
    throw new GitError(
      `git failed: ${command}: ${detail}`,
      args,
      stderr,
      typeof err.status === "number" ? err.status : null,
    );
  }
}

/** True exactly when `git <args>` exits with status 0. Never throws. */
export function gitOk(args: string[], options: { cwd?: string } = {}): boolean {
  const result = spawnSync("git", args, {
    cwd: options.cwd,
    stdio: ["ignore", "ignore", "ignore"],
  });
  if (result.error) return false;
  return result.status === 0;
}

/** Parses `git log --format=%H%x1f%P%x1f%B%x1e` output. Pure. */
export function parseLog(raw: string): CommitInfo[] {
  const commits: CommitInfo[] = [];
  for (const chunk of raw.split("\x1e")) {
    if (chunk.trim() === "") continue;
    const record = chunk.replace(/^\r?\n/, "");
    const fields = record.split("\x1f");
    if (fields.length !== 3) {
      throw new Error(
        `unexpected git log record (expected 3 fields, got ${fields.length})`,
      );
    }
    const [sha, parents, body] = fields as [string, string, string];
    commits.push({
      sha: sha.trim(),
      parents: parents.trim() === "" ? [] : parents.trim().split(/\s+/),
      message: trimTrailingNewlines(body),
    });
  }
  return commits;
}

/** Reads the commits selected by `range` (e.g. ["base..head"] or [sha, "--not", "--remotes"]). */
export function readCommits(range: string[], cwd?: string): CommitInfo[] {
  return parseLog(git(["log", LOG_FORMAT, ...range], { cwd }));
}
