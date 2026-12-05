import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GitError } from "../../../scripts/git/git.mts";
import {
  PushLineError,
  classify,
  parsePushLines,
  run,
} from "../../../scripts/git/pre-push.mts";
import type { RefUpdate } from "../../../scripts/git/pre-push.mts";
import type { CommitInfo } from "../../../scripts/git/rules.mts";

const ZERO = "0".repeat(40);
const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);

const line = (localRef: string, localSha: string, remoteRef: string, remoteSha = ZERO) =>
  `${localRef} ${localSha} ${remoteRef} ${remoteSha}\n`;

const commit = (sha: string, message: string, parents: string[] = [ZERO]): CommitInfo => ({
  sha,
  parents,
  message,
});

// Runs `run` with an in-memory commit table keyed by the pushed local SHA.
function runWith(stdin: string, commitsBySha: Record<string, CommitInfo[] | Error> = {}) {
  let stderr = "";
  const calls: string[][] = [];
  const code = run(["node", "pre-push.mts", "origin", "git@example.com:repo.git"], stdin, {
    readCommits: (range) => {
      calls.push(range);
      const result = commitsBySha[range[0]] ?? [];
      if (result instanceof Error) throw result;
      return result;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stderr, calls };
}

describe("parsePushLines", () => {
  it("parses a single update line", () => {
    expect(parsePushLines(line("refs/heads/fix/x", A, "refs/heads/fix/x", B))).toEqual([
      { localRef: "refs/heads/fix/x", localSha: A, remoteRef: "refs/heads/fix/x", remoteSha: B },
    ]);
  });

  it("parses multiple lines, tolerating CRLF and blank lines", () => {
    const stdin = `\r\n${line("refs/heads/a", A, "refs/heads/a").replace("\n", "\r\n")}\n  \n${line("refs/tags/v1.0.0", B, "refs/tags/v1.0.0")}\n`;
    const updates = parsePushLines(stdin);
    expect(updates.map((u) => u.remoteRef)).toEqual(["refs/heads/a", "refs/tags/v1.0.0"]);
    expect(updates[0].remoteSha).toBe(ZERO);
  });

  it("returns no updates for empty input", () => {
    expect(parsePushLines("")).toEqual([]);
  });

  it("parses deletion lines with a zero local SHA", () => {
    expect(parsePushLines(line("(delete)", ZERO, "refs/heads/old", A))).toEqual([
      { localRef: "(delete)", localSha: ZERO, remoteRef: "refs/heads/old", remoteSha: A },
    ]);
  });

  it("accepts 64-character SHA-256 object names", () => {
    const sha256 = "d".repeat(64);
    expect(parsePushLines(line("refs/heads/a", sha256, "refs/heads/a", "0".repeat(64)))[0].localSha).toBe(sha256);
  });

  it("throws PushLineError for a line with the wrong field count", () => {
    expect(() => parsePushLines(`${line("refs/heads/a", A, "refs/heads/a")}refs/heads/b ${A}\n`)).toThrow(
      PushLineError,
    );
    expect(() => parsePushLines(`refs/heads/b ${A}\n`)).toThrow(/line 1: expected 4 fields, got 2/);
  });

  it("throws PushLineError for an invalid object name", () => {
    expect(() => parsePushLines(line("refs/heads/a", "xyz", "refs/heads/a"))).toThrow(/invalid local object name/);
  });
});

describe("classify", () => {
  const u = (localSha: string, remoteRef: string): RefUpdate => ({
    localRef: "refs/heads/x",
    localSha,
    remoteRef,
    remoteSha: ZERO,
  });

  it("classifies each kind", () => {
    expect(classify(u(ZERO, "refs/heads/fix/x"))).toBe("delete");
    expect(classify(u("0".repeat(64), "refs/tags/v1.0.0"))).toBe("delete");
    expect(classify(u(A, "refs/tags/v1.0.0"))).toBe("tag");
    expect(classify(u(A, "refs/heads/fix/x"))).toBe("branch");
    expect(classify(u(A, "refs/notes/commits"))).toBe("other");
  });
});

describe("pre-push run", () => {
  it("accepts a valid branch with clean commits and reads the unpushed range", () => {
    const result = runWith(line("refs/heads/fix/x", A, "refs/heads/fix/x"), {
      [A]: [commit(A, "fix: prevent stale asset caching")],
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.calls).toEqual([[A, "--not", "--remotes"]]);
  });

  it("validates the destination branch name, not the local one", () => {
    const result = runWith(line("refs/heads/foo", A, "refs/heads/feature/x"), {
      [A]: [commit(A, "feat: add x")],
    });
    expect(result.code).toBe(0);
  });

  it("rejects an invalid destination branch name and names it", () => {
    const result = runWith(line("refs/heads/feature/x", A, "refs/heads/My_Branch"));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('"My_Branch"');
    expect(result.stderr).toContain("branch-name");
    expect(result.stderr).toContain("refs/heads/My_Branch");
  });

  it("rejects merge commits", () => {
    const result = runWith(line("refs/heads/fix/x", A, "refs/heads/fix/x"), {
      [A]: [commit(A, "fix: combine work", [B, C])],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("merge-commit");
    expect(result.stderr).toContain(A.slice(0, 7));
  });

  it("rejects fixup commits with the autosquash fix", () => {
    const result = runWith(line("refs/heads/fix/x", A, "refs/heads/fix/x"), {
      [A]: [commit(A, "fixup! fix: prevent stale asset caching")],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("autosquash");
    expect(result.stderr).toContain("git rebase --autosquash develop");
  });

  it("rejects non-release tags", () => {
    const result = runWith(line("refs/tags/latest", A, "refs/tags/latest"));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("tag-name");
    expect(result.stderr).toContain('"latest"');
  });

  it("accepts release tags without reading commits", () => {
    const result = runWith(line("refs/tags/v0.1.0", A, "refs/tags/v0.1.0"));
    expect(result).toEqual({ code: 0, stderr: "", calls: [] });
  });

  it("skips deletions and other refs", () => {
    const stdin =
      line("(delete)", ZERO, "refs/heads/Bad_Name", A) +
      line("(delete)", ZERO, "refs/tags/latest", A) +
      line("refs/notes/commits", A, "refs/notes/commits");
    expect(runWith(stdin)).toEqual({ code: 0, stderr: "", calls: [] });
  });

  it("fails closed when reading commits throws", () => {
    const failure = new GitError("git failed: git log x: fatal: bad object", ["log"], "fatal: bad object", 128);
    const result = runWith(line("refs/heads/fix/x", A, "refs/heads/fix/x"), { [A]: failure });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("error: git failed: git log x: fatal: bad object");
  });

  it("fails closed with a git failed message for non-Git errors", () => {
    const result = runWith(line("refs/heads/fix/x", A, "refs/heads/fix/x"), { [A]: new Error("boom") });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`error: git failed: git log ${A} --not --remotes: boom`);
  });

  it("aggregates problems across refs", () => {
    const stdin =
      line("refs/heads/a", A, "refs/heads/Bad") +
      line("refs/heads/fix/x", B, "refs/heads/fix/x") +
      line("refs/tags/nightly", C, "refs/tags/nightly") +
      line("refs/heads/fix/y", C, "refs/heads/fix/y");
    const result = runWith(stdin, {
      [A]: [commit(A, "feat: add a")],
      [B]: [commit(B, "update stuff")],
      [C]: [commit(C, "fix: keep y")],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('"Bad"');
    expect(result.stderr).toContain('"update stuff"');
    expect(result.stderr).toContain('"nightly"');
    expect(result.stderr).not.toContain("refs/heads/fix/y rejected");
    expect(result.stderr).toContain("3 refs with problems");
  });

  it("rejects malformed input", () => {
    const result = runWith("refs/heads/a only-two\n");
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^error: malformed pre-push input: line 1/);
  });
});

describe("pre-push CLI", () => {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  const spawnWith = (input: string) =>
    spawnSync(process.execPath, ["scripts/git/pre-push.mts", "origin", "url"], {
      cwd: root,
      encoding: "utf8",
      input,
    });

  it("exits 0 on empty input", () => {
    expect(spawnWith("").status).toBe(0);
  });

  it("exits 1 for a non-release tag push", () => {
    const result = spawnWith(line("refs/tags/latest", A, "refs/tags/latest"));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("tag-name");
  });
});
