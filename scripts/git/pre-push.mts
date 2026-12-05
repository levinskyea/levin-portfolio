// pre-push hook entry point. Husky runs `node scripts/git/pre-push.mts "$@"`.
// Git passes `<remote-name> <url>` as arguments and one line per pushed ref on
// stdin: `<local-ref> <local-sha> <remote-ref> <remote-sha>`.
//
// Branch pushes are checked for a valid destination branch name and for clean,
// linear history (Strict_Mode) over every commit no remote-tracking ref can
// reach. Tag pushes must be release tags. Deletions and other refs are skipped.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GitError, readCommits } from "./git.mts";
import {
  formatViolations,
  validateBranchName,
  validateHistory,
  validateTagName,
} from "./rules.mts";
import type { CommitInfo } from "./rules.mts";

/** One line of pre-push stdin. */
export interface RefUpdate {
  localRef: string;
  localSha: string;
  remoteRef: string;
  remoteSha: string;
}

export type RefKind = "delete" | "branch" | "tag" | "other";

export interface PrePushDeps {
  /** Reads the commits selected by `range`, e.g. [sha, "--not", "--remotes"]. */
  readCommits: (range: string[]) => CommitInfo[];
  stderr: (text: string) => void;
}

/** Raised by `parsePushLines` for a line that is not four fields with valid SHAs. */
export class PushLineError extends Error {
  readonly lineNumber: number;
  readonly line: string;

  constructor(lineNumber: number, line: string, reason: string) {
    super(`line ${lineNumber}: ${reason}: ${JSON.stringify(line)}`);
    this.name = "PushLineError";
    this.lineNumber = lineNumber;
    this.line = line;
  }
}

const BRANCH_PREFIX = "refs/heads/";
const TAG_PREFIX = "refs/tags/";
/** SHA-1 (40) or SHA-256 (64) object name. */
const SHA_PATTERN = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;
const ZERO_SHA_PATTERN = /^(?:0{40}|0{64})$/;

/**
 * Parses pre-push stdin. Tolerates CRLF line endings and blank lines.
 * Throws PushLineError for a malformed line. Pure.
 */
export function parsePushLines(stdin: string): RefUpdate[] {
  const updates: RefUpdate[] = [];
  const lines = stdin.split("\n");
  lines.forEach((raw, index) => {
    const line = raw.replace(/\r$/, "");
    if (line.trim() === "") return;
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 4) {
      throw new PushLineError(
        index + 1,
        line,
        `expected 4 fields, got ${fields.length}`,
      );
    }
    const [localRef, localSha, remoteRef, remoteSha] = fields as [
      string,
      string,
      string,
      string,
    ];
    if (!SHA_PATTERN.test(localSha)) {
      throw new PushLineError(index + 1, line, "invalid local object name");
    }
    if (!SHA_PATTERN.test(remoteSha)) {
      throw new PushLineError(index + 1, line, "invalid remote object name");
    }
    updates.push({ localRef, localSha, remoteRef, remoteSha });
  });
  return updates;
}

/** Deletion when the local SHA is all zeros; otherwise by the remote ref namespace. */
export function classify(u: RefUpdate): RefKind {
  if (ZERO_SHA_PATTERN.test(u.localSha)) return "delete";
  if (u.remoteRef.startsWith(TAG_PREFIX)) return "tag";
  if (u.remoteRef.startsWith(BRANCH_PREFIX)) return "branch";
  return "other";
}

/** Problems found for one ref, in the order they were detected. */
interface RefReport {
  update: RefUpdate;
  problems: string[];
}

function describeError(range: string[], error: unknown): string {
  if (error instanceof GitError) return `error: ${error.message}`;
  const reason = error instanceof Error ? error.message : String(error);
  return `error: git failed: git log ${range.join(" ")}: ${reason}`;
}

function checkUpdate(update: RefUpdate, deps: PrePushDeps): string[] {
  const kind = classify(update);
  if (kind === "delete" || kind === "other") return [];

  if (kind === "tag") {
    const verdict = validateTagName(update.remoteRef.slice(TAG_PREFIX.length));
    return verdict.ok ? [] : [verdict.message];
  }

  const problems: string[] = [];
  const branch = validateBranchName(
    update.remoteRef.slice(BRANCH_PREFIX.length),
  );
  if (!branch.ok) problems.push(branch.message);

  const range = [update.localSha, "--not", "--remotes"];
  let commits: CommitInfo[];
  try {
    commits = deps.readCommits(range);
  } catch (error) {
    problems.push(describeError(range, error));
    return problems;
  }
  const violations = validateHistory(commits, "strict");
  if (violations.length > 0) problems.push(formatViolations(violations));
  return problems;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * Validates every pushed ref and reports all problems at once.
 * Returns the exit code: 0 when the push may proceed, 1 otherwise.
 */
export function run(argv: string[], stdin: string, deps: PrePushDeps): number {
  const remote = argv[2] ?? "remote";

  let updates: RefUpdate[];
  try {
    updates = parsePushLines(stdin);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    deps.stderr(`error: malformed pre-push input: ${reason}\n`);
    return 1;
  }

  const reports: RefReport[] = [];
  for (const update of updates) {
    const problems = checkUpdate(update, deps);
    if (problems.length > 0) reports.push({ update, problems });
  }
  if (reports.length === 0) return 0;

  const sections = reports.map(({ update, problems }) =>
    [
      `push of ${update.localRef} to ${remote} ${update.remoteRef} rejected:`,
      ...problems,
    ].join("\n\n"),
  );
  sections.push(
    `error: push to ${remote} rejected (${plural(reports.length, "ref")} with problems); nothing was sent`,
  );
  deps.stderr(`${sections.join("\n\n")}\n`);
  return 1;
}

/** Reads all of stdin; an already-closed stdin (EOF) counts as no input. */
function readStdin(): string {
  try {
    return readFileSync(0, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EOF") return "";
    throw error;
  }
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
  const stderr = (text: string) => {
    process.stderr.write(text);
  };
  let stdin: string | null = null;
  try {
    stdin = readStdin();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    stderr(`error: cannot read pre-push input: ${reason}\n`);
    process.exitCode = 1;
  }
  if (stdin !== null) {
    const cwd = process.cwd();
    process.exitCode = run(process.argv, stdin, {
      readCommits: (range) => readCommits(range, cwd),
      stderr,
    });
  }
}
