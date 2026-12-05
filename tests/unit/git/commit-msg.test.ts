import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { HINT, USAGE, run } from "../../../scripts/git/commit-msg.mts";

// Runs `run` against an in-memory file map and captures stderr.
function runWith(files: Record<string, string>, argv: string[]) {
  let stderr = "";
  const code = run(
    argv,
    (path) => {
      if (!(path in files)) throw new Error(`ENOENT: no such file, open '${path}'`);
      return files[path];
    },
    (text) => {
      stderr += text;
    },
  );
  return { code, stderr };
}

const argvFor = (path: string) => ["node", "commit-msg.mts", path];

describe("commit-msg run", () => {
  it("accepts a valid message silently", () => {
    const result = runWith({ msg: "feat: add parameterized sql generation\n" }, argvFor("msg"));
    expect(result).toEqual({ code: 0, stderr: "" });
  });

  it("rejects an invalid message with the rule id and the retry hint", () => {
    const result = runWith({ msg: "feat: Add thing\n" }, argvFor("msg"));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("description-case");
    expect(result.stderr.trimEnd().endsWith(HINT)).toBe(true);
  });

  it("accepts autosquash commits in local mode", () => {
    expect(runWith({ msg: "fixup! feat: x\n" }, argvFor("msg"))).toEqual({ code: 0, stderr: "" });
  });

  it("prints usage and exits 2 when the path argument is missing", () => {
    const result = runWith({}, ["node", "commit-msg.mts"]);
    expect(result.code).toBe(2);
    expect(result.stderr).toContain(USAGE);
  });

  it("exits 1 when the message file cannot be read", () => {
    const result = runWith({}, argvFor("missing"));
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^error: cannot read commit message file missing: ENOENT/);
  });
});

describe("commit-msg CLI", () => {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "commit-msg-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  function spawnWith(message: string) {
    const file = join(dir, `msg-${Math.random().toString(36).slice(2)}`);
    writeFileSync(file, message, "utf8");
    return spawnSync(process.execPath, ["scripts/git/commit-msg.mts", file], {
      cwd: root,
      encoding: "utf8",
    });
  }

  it("exits 0 for a valid message", () => {
    const result = spawnWith("fix: prevent stale asset caching\n");
    expect(result.status).toBe(0);
  });

  it("exits 1 for an invalid message", () => {
    const result = spawnWith("update stuff\n");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(HINT);
  });
});
