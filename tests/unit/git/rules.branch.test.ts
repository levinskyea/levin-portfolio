import { describe, expect, it } from "vitest";
import {
  BRANCH_PREFIXES,
  validateBranchName,
  validateTagName,
} from "../../../scripts/git/rules.mts";

describe("validateBranchName", () => {
  it.each(["main", "develop"])("accepts the protected branch %s", (name) => {
    expect(validateBranchName(name)).toEqual({ ok: true });
  });

  it.each([
    "feature/x",
    "fix/portfolio-stability-audit",
    "chore/git-workflow",
    "docs/a1-b2",
  ])("accepts the work branch %s", (name) => {
    expect(validateBranchName(name)).toEqual({ ok: true });
  });

  it.each([
    "Feature/x",
    "feature/X",
    "feature/a_b",
    "feature/a--b",
    "feature/a-",
    "feature/",
    "feat/x",
    "bugfix/x",
    "feature/a/b",
    "master",
    "",
    "feature/a b",
  ])("rejects %j with rule branch-name", (name) => {
    const verdict = validateBranchName(name);
    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.rule).toBe("branch-name");
  });

  it("reports the name, the allowed prefixes, and an example", () => {
    const verdict = validateBranchName("bugfix/login");
    if (verdict.ok) throw new Error("expected a rejection");
    expect(verdict.message).toContain("error: branch name rejected (branch-name)");
    expect(verdict.message).toContain('"bugfix/login"');
    for (const prefix of BRANCH_PREFIXES) {
      expect(verdict.message).toContain(`${prefix}/`);
    }
    expect(verdict.message).toContain("feature/contact-form-validation");
  });
});

describe("validateTagName", () => {
  it.each(["v0.1.0", "v10.20.30"])("accepts the release tag %s", (name) => {
    expect(validateTagName(name)).toEqual({ ok: true });
  });

  it.each(["0.1.0", "v01.0.0", "v1.0", "release-1", "v1.0.0-rc.1"])(
    "rejects %j with rule tag-name",
    (name) => {
      const verdict = validateTagName(name);
      if (verdict.ok) throw new Error("expected a rejection");
      expect(verdict.rule).toBe("tag-name");
      expect(verdict.message).toContain(JSON.stringify(name));
      expect(verdict.message).toContain("vMAJOR.MINOR.PATCH");
      expect(verdict.message).toContain("v0.1.0");
    },
  );
});
