import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  planRelease,
  setLockVersion,
  setPackageVersion,
} from "../../../scripts/git/release-plan.mts";
import type { ReleaseState } from "../../../scripts/git/release-plan.mts";

const SHA = "a".repeat(40);
const OTHER_SHA = "b".repeat(40);

function state(overrides: Partial<ReleaseState> = {}): ReleaseState {
  return {
    requested: "0.2.0",
    currentBranch: "develop",
    dirty: false,
    developSha: SHA,
    originDevelopSha: SHA,
    tags: [],
    packageVersion: "0.1.0",
    mainIsAncestorOfDevelop: true,
    ...overrides,
  };
}

function errorOf(s: ReleaseState) {
  const plan = planRelease(s);
  if (plan.ok) throw new Error("expected the plan to fail");
  return plan;
}

describe("planRelease success", () => {
  it("plans a version bump as a non-empty commit", () => {
    expect(planRelease(state())).toEqual({
      ok: true,
      version: { major: 0, minor: 2, patch: 0 },
      tag: "v0.2.0",
      header: "release(v0.2.0)",
      allowEmpty: false,
    });
  });

  it("plans an empty commit when package.json already has the version", () => {
    const plan = planRelease(state({ requested: "0.1.0" }));
    expect(plan).toMatchObject({
      ok: true,
      tag: "v0.1.0",
      header: "release(v0.1.0)",
      allowEmpty: true,
    });
  });
});

describe("planRelease preconditions", () => {
  it("rejects a missing argument", () => {
    const plan = errorOf(state({ requested: undefined }));
    expect(plan.error).toBe("argument");
    expect(plan.message).toContain("npm run release -- X.Y.Z");
  });

  it("rejects a non-semver argument", () => {
    expect(errorOf(state({ requested: "1.0" })).error).toBe("argument");
    expect(errorOf(state({ requested: "01.0.0" })).error).toBe("argument");
  });

  it("suggests the bare version for a v-prefixed argument", () => {
    const plan = errorOf(state({ requested: "v0.1.0" }));
    expect(plan.error).toBe("argument");
    expect(plan.message).toContain("npm run release -- 0.1.0");
  });

  it("rejects a branch other than develop", () => {
    const plan = errorOf(state({ currentBranch: "main" }));
    expect(plan.error).toBe("branch");
    expect(plan.message).toContain("git switch develop");
    expect(errorOf(state({ currentBranch: null })).message).toContain(
      "detached",
    );
  });

  it("rejects a dirty working tree", () => {
    const plan = errorOf(state({ dirty: true }));
    expect(plan.error).toBe("dirty");
    expect(plan.message).toContain("git stash");
  });

  it("rejects develop that differs from origin/develop", () => {
    const plan = errorOf(state({ originDevelopSha: OTHER_SHA }));
    expect(plan.error).toBe("out-of-sync");
    expect(plan.message).toContain("git pull --ff-only");
  });

  it("rejects an unknown origin/develop and includes the fetch error", () => {
    const plan = errorOf(
      state({ originDevelopSha: null, fetchError: "could not resolve host" }),
    );
    expect(plan.error).toBe("out-of-sync");
    expect(plan.message).toContain("could not resolve host");
  });

  it("rejects a version that is not greater than an existing tag", () => {
    const plan = errorOf(state({ tags: ["v0.1.0", "v0.3.0", "v0.2.0"] }));
    expect(plan.error).toBe("version-not-greater");
    expect(plan.message).toContain("v0.3.0");
  });

  it("rejects when main is not an ancestor of develop", () => {
    const plan = errorOf(state({ mainIsAncestorOfDevelop: false }));
    expect(plan.error).toBe("main-not-ancestor");
  });

  it("reports the first failing precondition", () => {
    const all: Partial<ReleaseState> = {
      currentBranch: "main",
      dirty: true,
      originDevelopSha: OTHER_SHA,
      tags: ["v9.9.9"],
      mainIsAncestorOfDevelop: false,
    };
    expect(errorOf(state({ ...all, requested: "x" })).error).toBe("argument");
    expect(errorOf(state(all)).error).toBe("branch");
    expect(errorOf(state({ ...all, currentBranch: "develop" })).error).toBe(
      "dirty",
    );
    expect(
      errorOf(state({ ...all, currentBranch: "develop", dirty: false })).error,
    ).toBe("out-of-sync");
    expect(
      errorOf(
        state({
          ...all,
          currentBranch: "develop",
          dirty: false,
          originDevelopSha: SHA,
        }),
      ).error,
    ).toBe("version-not-greater");
  });
});

describe("planRelease tags", () => {
  it("ignores tags that are not release tags", () => {
    const tags = ["latest", "v1", "v01.0.0", "1.0.0", "v1.0.0-rc.1", "x9.9.9"];
    expect(planRelease(state({ requested: "0.1.0", tags })).ok).toBe(true);
  });

  it("blocks 0.1.0 and lower with v0.1.0, and allows 0.1.1", () => {
    const tags = ["v0.1.0"];
    expect(errorOf(state({ requested: "0.1.0", tags })).error).toBe(
      "version-not-greater",
    );
    expect(errorOf(state({ requested: "0.0.9", tags })).error).toBe(
      "version-not-greater",
    );
    expect(planRelease(state({ requested: "0.1.1", tags })).ok).toBe(true);
  });
});

describe("version setters", () => {
  it("setPackageVersion changes only the version field", () => {
    const input = { name: "x", version: "0.1.0", scripts: { a: "b" } };
    const out = setPackageVersion(JSON.stringify(input), "1.2.3");
    expect(out.endsWith("\n")).toBe(true);
    expect(JSON.parse(out)).toEqual({ ...input, version: "1.2.3" });
    expect(Object.keys(JSON.parse(out))).toEqual(Object.keys(input));
  });

  it("setLockVersion changes the top-level and root package versions", () => {
    const input = {
      name: "x",
      version: "0.1.0",
      lockfileVersion: 3,
      packages: {
        "": { name: "x", version: "0.1.0" },
        "node_modules/a": { version: "0.1.0" },
      },
    };
    const out = setLockVersion(JSON.stringify(input), "1.2.3");
    expect(out.endsWith("\n")).toBe(true);
    expect(JSON.parse(out)).toEqual({
      ...input,
      version: "1.2.3",
      packages: {
        "": { name: "x", version: "1.2.3" },
        "node_modules/a": { version: "0.1.0" },
      },
    });
  });

  it("setLockVersion tolerates a lockfile without packages", () => {
    const out = setLockVersion('{"version":"0.1.0"}', "1.0.0");
    expect(JSON.parse(out)).toEqual({ version: "1.0.0" });
  });

  it("reproduces the real package files byte for byte", () => {
    const root = fileURLToPath(new URL("../../..", import.meta.url));
    const read = (name: string) =>
      readFileSync(resolve(root, name), "utf8").replace(/\r\n/g, "\n");
    const pkg = read("package.json");
    const lock = read("package-lock.json");
    // Use the current version so the test survives every release bump.
    const version: string = JSON.parse(pkg).version;
    expect(JSON.parse(lock).version).toBe(version);
    expect(setPackageVersion(pkg, version)).toBe(pkg);
    expect(setLockVersion(lock, version)).toBe(lock);
  });
});
