/**
 * Pure workflow rules shared by the git hooks, the CI check, and the release
 * script. Nothing in this module touches git, the file system, or the process.
 */
import { formatSemver, parseSemver } from "./semver.mts";
import type { Semver } from "./semver.mts";

// ---------------------------------------------------------------------------
// Constants and shared types
// ---------------------------------------------------------------------------

export const ALLOWED_TYPES = ["feat", "fix", "chore", "docs"] as const;
export const BRANCH_PREFIXES = ["feature", "fix", "chore", "docs"] as const;
export const PROTECTED_BRANCHES = ["main", "develop"] as const;
export const MAX_HEADER_LENGTH = 72;

/** `local` is used at commit time; `strict` is used for pushes and pull requests. */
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

const OK: Verdict = { ok: true };

/**
 * Builds the multi-line rejection text used by every entry point:
 *
 *   error: <subject> rejected (<rule>)
 *     <label>:  <value>
 *
 * Labels are padded so the values line up.
 */
function formatRejection(
  subject: string,
  rule: RuleId,
  fields: Array<[label: string, value: string]>,
): string {
  // Longest label plus ":" and one space, e.g. "expected: ".
  const width = Math.max(...fields.map(([label]) => label.length)) + 2;
  const lines = fields.map(
    ([label, value]) => `  ${`${label}:`.padEnd(width)}${value}`,
  );
  return [`error: ${subject} rejected (${rule})`, ...lines].join("\n");
}

/** Quotes a value for display, escaping control characters and quotes. */
function quote(value: string): string {
  return JSON.stringify(value);
}

function reject(rule: RuleId, message: string): Verdict {
  return { ok: false, rule, message };
}

// ---------------------------------------------------------------------------
// Branch names
// ---------------------------------------------------------------------------

const BRANCH_NAME_PATTERN = new RegExp(
  `^(${BRANCH_PREFIXES.join("|")})/[a-z0-9]+(-[a-z0-9]+)*$`,
);
const BRANCH_EXAMPLE = "feature/contact-form-validation";

/**
 * Accepts `main`, `develop`, or `<prefix>/<lowercase-hyphenated-words>` where
 * the prefix is one of BRANCH_PREFIXES.
 */
export function validateBranchName(name: string): Verdict {
  if ((PROTECTED_BRANCHES as readonly string[]).includes(name)) return OK;
  if (BRANCH_NAME_PATTERN.test(name)) return OK;

  const slash = name.indexOf("/");
  const prefix = slash === -1 ? null : name.slice(0, slash);
  const problem =
    prefix !== null && (BRANCH_PREFIXES as readonly string[]).includes(prefix)
      ? "after the prefix, use lowercase letters and digits in words separated by single hyphens"
      : "the branch name must start with an allowed prefix followed by /";

  const prefixes = BRANCH_PREFIXES.map((p) => `${p}/`).join(", ");
  return reject(
    "branch-name",
    formatRejection("branch name", "branch-name", [
      ["name", quote(name)],
      ["problem", problem],
      [
        "expected",
        `<prefix>/<lowercase-hyphenated-words>   prefixes: ${prefixes}   or ${PROTECTED_BRANCHES.join(", ")}`,
      ],
      ["example", BRANCH_EXAMPLE],
    ]),
  );
}

// ---------------------------------------------------------------------------
// Commit messages
// ---------------------------------------------------------------------------

/** Line Git writes above the diff in `git commit -v`; it and everything after it are dropped. */
const SCISSORS_LINE = "# ------------------------ >8 ------------------------";

const AUTOSQUASH_PREFIXES = ["fixup! ", "squash! ", "amend! "] as const;
const GIT_DEFAULT_PREFIXES = ["Merge ", 'Revert "'] as const;
const FORBIDDEN_DESCRIPTIONS = [
  "fix",
  "update",
  "cleanup",
  "wip",
  "misc changes",
];
const FORBIDDEN_DESCRIPTION_PREFIXES = ["merge branch", "merge pull request"];

/** `<type>:` followed by a space or the end of the header. */
const TYPE_PATTERN = new RegExp(`^(${ALLOWED_TYPES.join("|")}):(?: |$)`);
const RELEASE_HEADER_PATTERN = /^release\(v(.+)\)$/;

const COMMIT_EXPECTED = `<type>: <description>   types: ${ALLOWED_TYPES.join(", ")}   or release(vX.Y.Z)`;
const COMMIT_EXAMPLE = "feat: add parameterized sql generation";
const AUTOSQUASH_FIX = "git rebase --autosquash develop";

/**
 * Normalizes CRLF to LF, drops the scissors line and everything after it,
 * drops lines starting with `#`, and trims trailing blank lines.
 */
export function stripComments(message: string): string {
  const lines = message.replace(/\r\n/g, "\n").split("\n");
  const scissors = lines.indexOf(SCISSORS_LINE);
  const kept = (scissors === -1 ? lines : lines.slice(0, scissors)).filter(
    (line) => !line.startsWith("#"),
  );
  while (kept.length > 0 && kept[kept.length - 1].trim() === "") kept.pop();
  return kept.join("\n");
}

/** Formats the release commit header, e.g. `release(v1.2.3)`. */
export function formatReleaseHeader(v: Semver): string {
  return `release(v${formatSemver(v)})`;
}

/** Parses an exact `release(vMAJOR.MINOR.PATCH)` header. */
export function parseReleaseHeader(header: string): Semver | null {
  const match = RELEASE_HEADER_PATTERN.exec(header);
  return match === null ? null : parseSemver(match[1]);
}

/**
 * Returns `candidate` when it is itself an accepted header, otherwise the
 * generic example, so a suggested fix never trips a later rule. The candidate
 * is checked with `suggest` off, so this never recurses more than one level.
 */
function exampleFrom(candidate: string, suggest: boolean): string {
  if (!suggest) return COMMIT_EXAMPLE;
  return checkCommitMessage(candidate, "strict", false).ok
    ? candidate
    : COMMIT_EXAMPLE;
}

function rejectCommit(
  rule: RuleId,
  header: string,
  problem: string,
  example: string = COMMIT_EXAMPLE,
  fix?: string,
): Verdict {
  const fields: Array<[string, string]> = [
    ["header", quote(header)],
    ["problem", problem],
  ];
  if (fix !== undefined) fields.push(["fix", fix]);
  fields.push(["expected", COMMIT_EXPECTED], ["example", example]);
  return reject(rule, formatRejection("commit message", rule, fields));
}

/**
 * Validates a commit message. Rules run in a fixed order and the first
 * failing rule is reported. Only the header (and whether line 2 is blank) is
 * inspected; the body is never checked.
 */
export function validateCommitMessage(message: string, mode: Mode): Verdict {
  return checkCommitMessage(message, mode, true);
}

/** `suggest` controls whether examples are derived from the rejected header. */
function checkCommitMessage(
  message: string,
  mode: Mode,
  suggest: boolean,
): Verdict {
  const lines = stripComments(message).split("\n");
  const header = lines[0];

  // 1. empty-message
  if (header.trim() === "") {
    return rejectCommit(
      "empty-message",
      header,
      "the commit message is empty or its first line is blank",
    );
  }

  // 2. git-default-header
  if (GIT_DEFAULT_PREFIXES.some((p) => header.startsWith(p))) {
    const isMerge = header.startsWith("Merge ");
    return rejectCommit(
      "git-default-header",
      header,
      isMerge
        ? "merge commits are not allowed"
        : "Git default revert headers are not allowed",
      isMerge ? COMMIT_EXAMPLE : "fix: revert contact form validation",
      isMerge
        ? "rebase instead of merging (git rebase develop), or reword the header"
        : "reword the header as fix: revert <change>",
    );
  }

  // 3. autosquash
  if (AUTOSQUASH_PREFIXES.some((p) => header.startsWith(p))) {
    if (mode === "local") return OK;
    return rejectCommit(
      "autosquash",
      header,
      `autosquash commits must be squashed before pushing: run ${AUTOSQUASH_FIX}`,
      COMMIT_EXAMPLE,
      AUTOSQUASH_FIX,
    );
  }

  // 4. header-length (counted in code points)
  const length = [...header].length;
  if (length > MAX_HEADER_LENGTH) {
    return rejectCommit(
      "header-length",
      header,
      `the header is ${length} characters; the limit is ${MAX_HEADER_LENGTH}`,
    );
  }

  // 5. blank-line
  if (lines.length > 1 && lines[1] !== "") {
    return rejectCommit(
      "blank-line",
      header,
      "line 2 must be empty; separate the body from the header with a blank line",
      exampleFrom(header, suggest),
    );
  }

  // 6. release header
  if (parseReleaseHeader(header) !== null) return OK;

  // 7. type
  const typeMatch = TYPE_PATTERN.exec(header);
  if (typeMatch === null) {
    return rejectCommit(
      "type",
      header,
      `the header must start with one of ${ALLOWED_TYPES.join(", ")} followed by ": " (no scope, no !)`,
    );
  }
  const description = header.slice(typeMatch[1].length + 2);
  const type = typeMatch[1];

  // 8. description-empty
  if (description === "" || /^\s/u.test(description)) {
    return rejectCommit(
      "description-empty",
      header,
      "the description must follow a single space after the colon",
      exampleFrom(`${type}: ${description.trimStart()}`, suggest),
    );
  }

  // 9. description-case
  if (/^\p{Lu}/u.test(description)) {
    const first = [...description][0];
    return rejectCommit(
      "description-case",
      header,
      "the description must start with a lowercase letter",
      exampleFrom(
        `${type}: ${first.toLowerCase()}${description.slice(first.length)}`,
        suggest,
      ),
    );
  }

  // 10. description-period
  if (description.endsWith(".")) {
    return rejectCommit(
      "description-period",
      header,
      "the description must not end with a period",
      exampleFrom(`${type}: ${description.replace(/\.+$/, "")}`, suggest),
    );
  }

  // 11. description-forbidden
  const lowered = description.toLowerCase();
  if (
    FORBIDDEN_DESCRIPTIONS.includes(lowered) ||
    FORBIDDEN_DESCRIPTION_PREFIXES.some((p) => lowered.startsWith(p))
  ) {
    return rejectCommit(
      "description-forbidden",
      header,
      "the description must name the delivered capability, not the activity",
    );
  }

  return OK;
}

// ---------------------------------------------------------------------------
// Tag names
// ---------------------------------------------------------------------------

const TAG_EXAMPLE = "v0.1.0";

/** Accepts `v` followed by an exact Semver, for example `v0.1.0`. */
export function validateTagName(name: string): Verdict {
  if (name.startsWith("v") && parseSemver(name.slice(1)) !== null) return OK;
  return reject(
    "tag-name",
    formatRejection("tag name", "tag-name", [
      ["name", quote(name)],
      [
        "problem",
        "tags must be release tags: v followed by MAJOR.MINOR.PATCH without leading zeros or suffixes",
      ],
      ["expected", "vMAJOR.MINOR.PATCH"],
      ["example", TAG_EXAMPLE],
    ]),
  );
}

// ---------------------------------------------------------------------------
// History (task 5.15): CommitInfo, Violation, validateHistory, formatViolations
// ---------------------------------------------------------------------------

/** One commit as read from `git log`. */
export interface CommitInfo {
  sha: string;
  parents: string[];
  message: string;
}

/** One failed rule for one commit. `message` is the full rejection text. */
export interface Violation {
  sha: string;
  header: string;
  rule: RuleId;
  message: string;
}

const SHORT_SHA_LENGTH = 7;
const MERGE_FIX = "git rebase origin/develop";

function shortSha(sha: string): string {
  return sha.slice(0, SHORT_SHA_LENGTH);
}

/** First line of the message after comments are stripped, or "" when there is none. */
function headerOf(message: string): string {
  return stripComments(message).split("\n")[0] ?? "";
}

/**
 * Checks each commit for merge parents and for an accepted message. Returns
 * every violation in input order; for a single commit the merge-commit
 * violation comes before the message violation.
 */
export function validateHistory(
  commits: CommitInfo[],
  mode: Mode,
): Violation[] {
  const violations: Violation[] = [];
  for (const commit of commits) {
    const header = headerOf(commit.message);

    if (commit.parents.length > 1) {
      violations.push({
        sha: commit.sha,
        header,
        rule: "merge-commit",
        message: formatRejection("commit", "merge-commit", [
          ["commit", shortSha(commit.sha)],
          ["header", quote(header)],
          [
            "problem",
            `merge commits are not allowed (${commit.parents.length} parents); history must stay linear`,
          ],
          ["fix", `rebase instead of merging, e.g. ${MERGE_FIX}`],
        ]),
      });
    }

    const verdict = validateCommitMessage(commit.message, mode);
    if (!verdict.ok) {
      violations.push({
        sha: commit.sha,
        header,
        rule: verdict.rule,
        message: verdict.message,
      });
    }
  }
  return violations;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function indent(text: string, prefix: string): string {
  return text
    .split("\n")
    .map((line) => (line === "" ? line : `${prefix}${line}`))
    .join("\n");
}

/**
 * Renders violations grouped by commit, in first-seen order:
 *
 *   error: 2 problems in 1 commit
 *
 *   abc1234 "Merge branch 'x'"
 *     <violation message, indented>
 *
 *   hint: ...
 *
 * Returns "" when there are no violations.
 */
export function formatViolations(violations: Violation[]): string {
  if (violations.length === 0) return "";

  const groups = new Map<string, Violation[]>();
  for (const v of violations) {
    const group = groups.get(v.sha);
    if (group === undefined) groups.set(v.sha, [v]);
    else group.push(v);
  }

  const sections: string[] = [
    `error: ${plural(violations.length, "problem")} in ${plural(groups.size, "commit")}`,
  ];
  for (const [sha, group] of groups) {
    const lines = [`${shortSha(sha)} ${quote(group[0].header)}`];
    for (const v of group) lines.push(indent(v.message, "  "));
    sections.push(lines.join("\n"));
  }

  const hints: string[] = [];
  if (violations.some((v) => v.rule === "merge-commit")) {
    hints.push(
      `hint: merge commits are not allowed; rebase instead, e.g. ${MERGE_FIX}`,
    );
  }
  if (violations.some((v) => v.rule === "autosquash")) {
    hints.push(
      `hint: squash fixup!/squash!/amend! commits with ${AUTOSQUASH_FIX}`,
    );
  }
  if (hints.length > 0) sections.push(hints.join("\n"));

  return sections.join("\n\n");
}
