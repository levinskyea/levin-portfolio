import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  GitError,
  git,
  gitOk,
  parseLog,
  readCommits,
} from "../../../scripts/git/git.mts";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const SHA_C = "c".repeat(40);

/** Builds one record the way `git log --format=%H%x1f%P%x1f%B%x1e` prints it. */
function record(sha: string, parents: string[], body: string): string {
  return `${sha}\x1f${parents.join(" ")}\x1f${body}\x1e`;
}

describe("parseLog", () => {
  it("returns [] for empty or whitespace-only input", () => {
    expect(parseLog("")).toEqual([]);
    expect(parseLog("\n")).toEqual([]);
    expect(parseLog("\x1e\n\x1e")).toEqual([]);
  });

  it("parses a root commit with no parents", () => {
    expect(parseLog(record(SHA_A, [], "feat: a\n"))).toEqual([
      { sha: SHA_A, parents: [], message: "feat: a" },
    ]);
  });

  it("parses a merge commit with two parents", () => {
    const [commit] = parseLog(
      record(SHA_A, [SHA_B, SHA_C], "Merge branch 'x'\n"),
    );
    expect(commit?.parents).toEqual([SHA_B, SHA_C]);
    expect(commit?.message).toBe("Merge branch 'x'");
  });

  it("keeps multi-line bodies with blank lines and strips record separators", () => {
    const body = "feat: a\n\nfirst paragraph\n\n  indented line\nlast\n\n";
    const raw = `${record(SHA_A, [SHA_B], body)}\n${record(SHA_B, [], "fix: b\n")}\n`;
    expect(parseLog(raw)).toEqual([
      {
        sha: SHA_A,
        parents: [SHA_B],
        message: "feat: a\n\nfirst paragraph\n\n  indented line\nlast",
      },
      { sha: SHA_B, parents: [], message: "fix: b" },
    ]);
  });
});

describe("git wrapper against a temporary repository", () => {
  let dir: string;
  // -c flags keep identity and signing local to each command; no config is written.
  const commitFlags = [
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@example.com",
    "-c",
    "commit.gpgsign=false",
  ];

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "git-wrapper-"));
    git(["init", "-b", "main"], { cwd: dir });
    git(
      [
        ...commitFlags,
        "commit",
        "--allow-empty",
        "-m",
        "feat: a",
        "-m",
        "body line",
      ],
      { cwd: dir },
    );
  });

  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("readCommits returns the commit with its full message", () => {
    const commits = readCommits(["HEAD"], dir);
    expect(commits).toHaveLength(1);
    expect(commits[0]?.sha).toMatch(/^[0-9a-f]{40}$/);
    expect(commits[0]?.parents).toEqual([]);
    expect(commits[0]?.message).toBe("feat: a\n\nbody line");
  });

  it("git trims only trailing newlines from stdout", () => {
    expect(git(["rev-parse", "HEAD"], { cwd: dir })).toMatch(/^[0-9a-f]{40}$/);
  });

  it("gitOk reports exit status without throwing", () => {
    expect(gitOk(["rev-parse", "--verify", "HEAD"], { cwd: dir })).toBe(true);
    expect(gitOk(["rev-parse", "--verify", "nope"], { cwd: dir })).toBe(false);
  });

  it("git throws GitError with args, stderr, and status on failure", () => {
    let caught: unknown;
    try {
      git(["rev-parse", "--verify", "nope"], { cwd: dir });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GitError);
    const err = caught as GitError;
    expect(err.args).toEqual(["rev-parse", "--verify", "nope"]);
    expect(err.status).not.toBe(0);
    expect(err.status).not.toBeNull();
    expect(err.message).toMatch(/^git failed: git rev-parse --verify nope: /);
    expect(err.stderr.length).toBeGreaterThan(0);
  });
});
