import { describe, expect, it } from "vitest";
import { GitError } from "../../../scripts/git/git.mts";
import {
  parseCheckPrArgs,
  run,
  UsageError,
} from "../../../scripts/git/check-pr.mts";
import type { CheckPrDeps } from "../../../scripts/git/check-pr.mts";
import type { CommitInfo } from "../../../scripts/git/rules.mts";

const BASE = "b".repeat(40);
const HEAD = "h".repeat(40);
const P1 = "1".repeat(40);
const P2 = "2".repeat(40);

const commit = (
  sha: string,
  message: string,
  parents: string[] = [P1],
): CommitInfo => ({
  sha,
  parents,
  message,
});

interface Fake {
  refs?: Record<string, string>;
  ancestor?: boolean;
  commits?: CommitInfo[] | Error;
}

const defaultRefs: Record<string, string> = {
  "origin/develop^{commit}": BASE,
  "HEAD^{commit}": HEAD,
};
const goodArgs = [
  "--base-ref",
  "develop",
  "--head",
  "HEAD",
  "--branch",
  "chore/git-workflow",
];

function runWith(args: string[], fake: Fake = {}) {
  let stdout = "";
  let stderr = "";
  const ranges: string[][] = [];
  const ancestorCalls: [string, string][] = [];
  const refs = fake.refs ?? defaultRefs;
  const deps: CheckPrDeps = {
    revParse: (ref) => refs[ref] ?? null,
    isAncestor: (a, b) => {
      ancestorCalls.push([a, b]);
      return fake.ancestor ?? true;
    },
    readCommits: (range) => {
      ranges.push(range);
      const result = fake.commits ?? [
        commit(HEAD, "chore: add release script"),
      ];
      if (result instanceof Error) throw result;
      return result;
    },
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  };
  const code = run(["node", "check-pr.mts", ...args], deps);
  return { code, stdout, stderr, ranges, ancestorCalls };
}

describe("parseCheckPrArgs", () => {
  it("parses the three required options", () => {
    expect(parseCheckPrArgs(goodArgs)).toEqual({
      baseRef: "develop",
      head: "HEAD",
      branch: "chore/git-workflow",
    });
    expect(
      parseCheckPrArgs(["--base-ref=main", "--head=abc", "--branch=develop"]),
    ).toEqual({
      baseRef: "main",
      head: "abc",
      branch: "develop",
    });
  });

  it("rejects missing, empty, unknown, and positional arguments", () => {
    expect(() =>
      parseCheckPrArgs(["--base-ref", "develop", "--head", "HEAD"]),
    ).toThrow(/--branch/);
    expect(() =>
      parseCheckPrArgs([...goodArgs.slice(0, 4), "--branch="]),
    ).toThrow(UsageError);
    expect(() => parseCheckPrArgs([...goodArgs, "--force"])).toThrow(
      UsageError,
    );
    expect(() => parseCheckPrArgs([...goodArgs, "extra"])).toThrow(UsageError);
  });

  it("rejects refs that start with a dash", () => {
    expect(() =>
      parseCheckPrArgs([
        "--base-ref",
        "develop",
        "--head=--output=x",
        "--branch",
        "fix/x",
      ]),
    ).toThrow(/--head must not start with "-"/);
    expect(() =>
      parseCheckPrArgs([
        "--base-ref=-x",
        "--head",
        "HEAD",
        "--branch",
        "fix/x",
      ]),
    ).toThrow(/--base-ref must not start with "-"/);
  });
});

describe("check-pr run", () => {
  it("passes a valid, rebased branch and prints an ok line", () => {
    const result = runWith(goodArgs, {
      commits: [
        commit(HEAD, "chore: add release script"),
        commit(P1, "docs: define git workflow"),
      ],
    });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe(
      "ok: chore/git-workflow has 2 commits after origin/develop, all valid\n",
    );
    expect(result.ancestorCalls).toEqual([[BASE, HEAD]]);
    expect(result.ranges).toEqual([[`${BASE}..${HEAD}`]]);
  });

  it("rejects an invalid branch name", () => {
    const result = runWith([
      "--base-ref",
      "develop",
      "--head",
      "HEAD",
      "--branch",
      "My_Branch",
    ]);
    expect(result.code).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("branch-name");
    expect(result.stderr).toContain('"My_Branch"');
  });

  it("rejects a branch that is not rebased onto the base, with the rebase command", () => {
    const result = runWith(goodArgs, { ancestor: false });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "error: branch is not rebased onto origin/develop",
    );
    expect(result.stderr).toContain(
      "git fetch origin && git rebase origin/develop",
    );
  });

  it("rejects a merge commit in the range", () => {
    const result = runWith(goodArgs, {
      commits: [commit(HEAD, "fix: combine work", [P1, P2])],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("merge-commit");
    expect(result.stderr).toContain(HEAD.slice(0, 7));
  });

  it("rejects a fixup commit in the range", () => {
    const result = runWith(goodArgs, {
      commits: [commit(HEAD, "fixup! chore: add release script")],
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("autosquash");
    expect(result.stderr).toContain("git rebase --autosquash develop");
  });

  it("reports every problem together", () => {
    const result = runWith(
      ["--base-ref", "develop", "--head", "HEAD", "--branch", "Bad"],
      {
        ancestor: false,
        commits: [commit(HEAD, "update stuff")],
      },
    );
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('"Bad"');
    expect(result.stderr).toContain("not rebased");
    expect(result.stderr).toContain('"update stuff"');
    expect(result.stderr).toContain("3 problems");
  });

  it("exits 2 with usage for missing arguments", () => {
    const result = runWith(["--base-ref", "develop"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("usage: node scripts/git/check-pr.mts");
    expect(result.ranges).toEqual([]);
  });

  it("exits 2 for a ref starting with a dash", () => {
    const result = runWith([
      "--base-ref",
      "develop",
      "--head=-p",
      "--branch",
      "fix/x",
    ]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('--head must not start with "-"');
    expect(result.ranges).toEqual([]);
  });

  it("exits 1 when a ref cannot be resolved, without reading history", () => {
    const result = runWith(goodArgs, { refs: { "HEAD^{commit}": HEAD } });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "cannot resolve origin/develop to a commit",
    );
    expect(result.ranges).toEqual([]);
    expect(result.ancestorCalls).toEqual([]);
  });

  it("fails closed when git fails while reading commits", () => {
    const failure = new GitError(
      "git failed: git log x: fatal: bad object",
      ["log"],
      "fatal: bad object",
      128,
    );
    const result = runWith(goodArgs, { commits: failure });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      "error: git failed: git log x: fatal: bad object",
    );
    expect(result.stdout).toBe("");
  });
});
