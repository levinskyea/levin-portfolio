import { describe, expect, it } from "vitest";
import { run } from "../../../scripts/release.mts";
import type { ReleaseDeps } from "../../../scripts/release.mts";
import type { ReleaseState } from "../../../scripts/git/release-plan.mts";

const DEVELOP = "d".repeat(40);
const OLD_MAIN = "a".repeat(40);
const RELEASE = "r".repeat(40);

const PACKAGE_JSON = `{\n  "name": "site",\n  "version": "0.1.0",\n  "private": true\n}\n`;
const PACKAGE_LOCK = `{\n  "name": "site",\n  "version": "0.1.0",\n  "lockfileVersion": 3,\n  "packages": {\n    "": {\n      "name": "site",\n      "version": "0.1.0"\n    }\n  }\n}\n`;

function cleanState(requested: string): ReleaseState {
  return {
    requested,
    currentBranch: "develop",
    dirty: false,
    developSha: DEVELOP,
    originDevelopSha: DEVELOP,
    tags: [],
    packageVersion: "0.1.0",
    mainIsAncestorOfDevelop: true,
  };
}

interface Fake {
  state?: Partial<ReleaseState>;
  /** Makes `exec` throw for the first call whose args start with this prefix. */
  failExec?: string[];
  /** Makes `writeFile` throw for this path. */
  failWrite?: string;
}

function runWith(version: string | undefined, fake: Fake = {}) {
  let stdout = "";
  let stderr = "";
  const execs: string[][] = [];
  const writes: [string, string][] = [];
  const stateCalls: string[] = [];
  const files: Record<string, string> = {
    "package.json": PACKAGE_JSON,
    "package-lock.json": PACKAGE_LOCK,
  };

  const deps: ReleaseDeps = {
    readState: (requested) => {
      stateCalls.push(requested);
      return { ...cleanState(requested), ...fake.state };
    },
    readFile: (path) => {
      const text = files[path];
      if (text === undefined) throw new Error(`ENOENT: ${path}`);
      return text;
    },
    writeFile: (path, text) => {
      if (path === fake.failWrite) throw new Error(`EACCES: ${path}`);
      writes.push([path, text]);
    },
    exec: (args) => {
      execs.push(args);
      const prefix = fake.failExec;
      if (prefix !== undefined && prefix.every((part, i) => args[i] === part)) {
        throw new Error(`git failed: git ${args.join(" ")}: boom`);
      }
      if (args[0] === "rev-parse" && args.includes("main^{commit}")) return OLD_MAIN;
      if (args[0] === "rev-parse") return RELEASE;
      return "";
    },
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  };

  const argv = ["node", "scripts/release.mts"];
  if (version !== undefined) argv.push(version);
  const code = run(argv, deps);
  return { code, stdout, stderr, execs, writes, stateCalls };
}

const pushed = (execs: string[][]) =>
  execs.some((args) => args.some((arg) => arg.includes("push")));

const FF_UNDO = `git switch main && git reset --keep ${OLD_MAIN} && git switch develop`;
const RESTORE = "git restore --staged --worktree package.json package-lock.json";

/** The "to recover" lines of a failure report, in printed order. */
function undoLines(stderr: string): string[] {
  const start = stderr.indexOf("to recover, run these commands in order:");
  if (start === -1) return [];
  const block = stderr.slice(start).split("\n\n")[0] ?? "";
  return block
    .split("\n")
    .slice(1)
    .map((line) => line.trim());
}

describe("release script: success", () => {
  it("bumps the version, commits, tags, and fast-forwards main", () => {
    const r = runWith("0.2.0", { state: { tags: ["v0.1.0"] } });

    expect(r.code).toBe(0);
    expect(r.stderr).toBe("");
    expect(r.writes.map(([path]) => path)).toEqual([
      "package.json",
      "package-lock.json",
    ]);
    const pkg = JSON.parse(r.writes[0]![1]);
    const lock = JSON.parse(r.writes[1]![1]);
    expect(pkg.version).toBe("0.2.0");
    expect(lock.version).toBe("0.2.0");
    expect(lock.packages[""].version).toBe("0.2.0");

    expect(r.execs).toEqual([
      ["rev-parse", "--verify", "main^{commit}"],
      ["add", "--", "package.json", "package-lock.json"],
      ["commit", "-m", "release(v0.2.0)"],
      ["tag", "-a", "v0.2.0", "-m", "release(v0.2.0)"],
      ["switch", "main"],
      ["merge", "--ff-only", "develop"],
      ["switch", "develop"],
      ["rev-parse", "main"],
    ]);

    expect(r.stdout).toContain("ok: released v0.2.0");
    expect(r.stdout).toContain(`fast-forwarded to ${RELEASE.slice(0, 7)}`);
    expect(r.stdout).toContain("nothing was pushed");
    const pushLines = r.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("git push"));
    expect(pushLines).toEqual([
      "git push origin develop",
      "git push origin main",
      "git push origin v0.2.0",
    ]);
    expect(pushed(r.execs)).toBe(false);
  });

  it("creates an empty commit and writes no files when the version is unchanged", () => {
    const r = runWith("0.1.0");

    expect(r.code).toBe(0);
    expect(r.writes).toEqual([]);
    expect(r.execs.some((args) => args[0] === "add")).toBe(false);
    expect(r.execs).toContainEqual([
      "commit",
      "--allow-empty",
      "-m",
      "release(v0.1.0)",
    ]);
    expect(r.execs).toContainEqual(["tag", "-a", "v0.1.0", "-m", "release(v0.1.0)"]);
    expect(r.stdout).toContain("git push origin v0.1.0");
    expect(pushed(r.execs)).toBe(false);
  });
});

describe("release script: refused before any change", () => {
  it("rejects a missing argument without reading repository state", () => {
    const r = runWith(undefined);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("a release version is required");
    expect(r.stateCalls).toEqual([]);
    expect(r.execs).toEqual([]);
    expect(r.writes).toEqual([]);
  });

  it("rejects a non-semver argument without reading repository state", () => {
    const r = runWith("v1.0.0");
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('drop the "v" prefix');
    expect(r.stateCalls).toEqual([]);
    expect(r.execs).toEqual([]);
  });

  it.each<[string, Partial<ReleaseState>, string]>([
    ["branch", { currentBranch: "chore/git-workflow" }, "releases are cut from develop"],
    ["dirty", { dirty: true }, "uncommitted or untracked"],
    ["out-of-sync", { originDevelopSha: "e".repeat(40) }, "differs from origin/develop"],
    ["version-not-greater", { tags: ["v0.3.0"] }, "existing release tag v0.3.0"],
    ["main-not-ancestor", { mainIsAncestorOfDevelop: false }, "main is not an ancestor"],
  ])("stops on a %s planner error with no git commands or writes", (_name, state, text) => {
    const r = runWith("0.2.0", { state });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain(text);
    expect(r.execs).toEqual([]);
    expect(r.writes).toEqual([]);
    expect(r.stdout).toBe("");
  });

  it("reports a state read failure and exits 1", () => {
    let execCalled = false;
    const deps: ReleaseDeps = {
      readState: () => {
        throw new Error("cannot resolve branch develop");
      },
      readFile: () => "",
      writeFile: () => {
        throw new Error("unexpected write");
      },
      exec: () => {
        execCalled = true;
        return "";
      },
      stdout: () => {},
      stderr: (text) => {
        expect(text).toContain("cannot resolve branch develop");
      },
    };
    expect(run(["node", "release.mts", "0.2.0"], deps)).toBe(1);
    expect(execCalled).toBe(false);
  });
});

describe("release script: step failures", () => {
  it.each<[string, Fake, string[], string[]]>([
    [
      "update-versions",
      { failWrite: "package-lock.json" },
      [],
      [RESTORE],
    ],
    [
      "update-versions",
      { failExec: ["add"] },
      [],
      [RESTORE],
    ],
    [
      "commit",
      { failExec: ["commit"] },
      ["update-versions"],
      [RESTORE],
    ],
    [
      "tag",
      { failExec: ["tag"] },
      ["update-versions", "commit"],
      ["git reset --soft HEAD~1", RESTORE],
    ],
    [
      "fast-forward-main",
      { failExec: ["merge"] },
      ["update-versions", "commit", "tag"],
      [FF_UNDO, "git tag -d v0.2.0", "git reset --soft HEAD~1", RESTORE],
    ],
  ])(
    "fails at %s and prints completed steps and reverse undo commands",
    (step, fake, completed, undo) => {
      const r = runWith("0.2.0", fake);

      expect(r.code).toBe(1);
      expect(r.stdout).toBe("");
      expect(r.stderr).toMatch(
        new RegExp(`^error: release failed at step ${step}: `),
      );
      for (const name of completed) expect(r.stderr).toContain(`  - ${name}: `);
      if (completed.length === 0) expect(r.stderr).toContain("(none)");
      expect(undoLines(r.stderr)).toEqual(undo);
      expect(r.stderr).toContain("nothing was pushed.");
      expect(pushed(r.execs)).toBe(false);
    },
  );

  it("stops at the failing step and runs nothing after it", () => {
    const r = runWith("0.2.0", { failExec: ["tag"] });
    const last = r.execs[r.execs.length - 1];
    expect(last?.[0]).toBe("tag");
    expect(r.execs.some((args) => args[0] === "switch")).toBe(false);
  });

  it("lists no undo commands when the empty release commit fails", () => {
    const r = runWith("0.1.0", { failExec: ["commit"] });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("(none)");
    expect(r.stderr).toContain("nothing was changed.");
    expect(undoLines(r.stderr)).toEqual([]);
  });

  it("refuses before any step when main cannot be resolved", () => {
    const r = runWith("0.2.0", { failExec: ["rev-parse", "--verify", "main^{commit}"] });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("cannot resolve main");
    expect(r.writes).toEqual([]);
    expect(r.execs).toHaveLength(1);
  });
});
