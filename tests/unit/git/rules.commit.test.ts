import { describe, expect, it } from "vitest";
import {
  ALLOWED_TYPES,
  formatReleaseHeader,
  parseReleaseHeader,
  stripComments,
  validateCommitMessage,
  type Mode,
  type RuleId,
} from "../../../scripts/git/rules.mts";

const MODES: Mode[] = ["local", "strict"];

function ruleOf(message: string, mode: Mode = "strict"): RuleId | "ok" {
  const verdict = validateCommitMessage(message, mode);
  return verdict.ok ? "ok" : verdict.rule;
}

describe("stripComments", () => {
  it("drops # lines, normalizes CRLF, and trims trailing blank lines", () => {
    expect(stripComments("feat: x\r\n# comment\r\n\r\nbody\r\n\r\n# end\r\n\r\n")).toBe(
      "feat: x\n\nbody",
    );
  });

  it("drops the scissors line and everything after it", () => {
    const message = [
      "feat: x",
      "",
      "body",
      "# ------------------------ >8 ------------------------",
      "diff --git a/file b/file",
      "+added line",
    ].join("\n");
    expect(stripComments(message)).toBe("feat: x\n\nbody");
  });
});

describe("release headers", () => {
  it("formats and parses release(vX.Y.Z)", () => {
    expect(formatReleaseHeader({ major: 1, minor: 2, patch: 3 })).toBe("release(v1.2.3)");
    expect(parseReleaseHeader("release(v1.2.3)")).toEqual({ major: 1, minor: 2, patch: 3 });
  });

  it.each(["release(v01.0.0)", "release(1.0.0)", "release(v1.0)", "release(v1.0.0) x"])(
    "does not parse %j",
    (header) => {
      expect(parseReleaseHeader(header)).toBeNull();
    },
  );
});

describe("validateCommitMessage", () => {
  describe.each(MODES)("in %s mode", (mode) => {
    it.each(ALLOWED_TYPES)("accepts a valid %s header", (type) => {
      expect(ruleOf(`${type}: add parameterized sql generation`, mode)).toBe("ok");
    });

    it.each(["release(v0.1.0)", "release(v10.20.30)"])("accepts %s", (header) => {
      expect(ruleOf(header, mode)).toBe("ok");
    });

    it.each(["feat: add SQL support", "feat: 2fa login"])("accepts %j", (header) => {
      expect(ruleOf(header, mode)).toBe("ok");
    });
  });

  it("ignores comment lines", () => {
    expect(ruleOf("# Please enter the commit message\nfeat: add x\n# trailing\n")).toBe("ok");
  });

  it("ignores the body after a blank line", () => {
    expect(ruleOf("feat: add x\n\nWIP. Fixed Stuff.\nMerge branch 'y'")).toBe("ok");
  });

  it.each(["", "\n\n", "# only a comment\n# another"])(
    "rejects %j with empty-message",
    (message) => {
      expect(ruleOf(message)).toBe("empty-message");
    },
  );

  it.each(["Merge branch 'x'", "Merge pull request #1 from a/b", 'Revert "feat: x"'])(
    "rejects %j with git-default-header",
    (header) => {
      expect(ruleOf(header, "local")).toBe("git-default-header");
      expect(ruleOf(header, "strict")).toBe("git-default-header");
    },
  );

  it("suggests fix: revert <change> for Git revert headers", () => {
    const verdict = validateCommitMessage('Revert "feat: x"', "strict");
    if (verdict.ok) throw new Error("expected a rejection");
    expect(verdict.message).toContain("fix: revert <change>");
  });

  it.each(["fixup! feat: x", "squash! feat: x", "amend! feat: x"])(
    "accepts %j locally and rejects it strictly",
    (header) => {
      expect(ruleOf(header, "local")).toBe("ok");
      const verdict = validateCommitMessage(header, "strict");
      if (verdict.ok) throw new Error("expected a rejection");
      expect(verdict.rule).toBe("autosquash");
      expect(verdict.message).toContain("git rebase --autosquash develop");
    },
  );

  it("accepts 72-character headers and rejects 73-character headers", () => {
    const prefix = "feat: ";
    const at72 = prefix + "a".repeat(72 - prefix.length);
    const at73 = prefix + "a".repeat(73 - prefix.length);
    expect(at72).toHaveLength(72);
    expect(ruleOf(at72)).toBe("ok");
    expect(ruleOf(at73)).toBe("header-length");
  });

  it("rejects a non-empty line 2 with blank-line", () => {
    expect(ruleOf("feat: add x\nmore details")).toBe("blank-line");
  });

  it.each(["feat:x", "feat(nav): x", "feat!: x", "Feat: x", "style: x", "release(v1.0)"])(
    "rejects %j with type",
    (header) => {
      expect(ruleOf(header)).toBe("type");
    },
  );

  it.each(["feat:", "feat: ", "feat:  x"])("rejects %j with description-empty", (header) => {
    expect(ruleOf(header)).toBe("description-empty");
  });

  it("rejects an uppercase description with description-case", () => {
    expect(ruleOf("feat: Add x")).toBe("description-case");
  });

  it("rejects a trailing period with description-period", () => {
    expect(ruleOf("feat: add x.")).toBe("description-period");
  });

  it.each([
    "fix: fix",
    "chore: update",
    "chore: cleanup",
    "feat: wip",
    "chore: misc changes",
    "chore: mISC CHANGES",
    "chore: merge branch 'develop' into x",
    "chore: merge pull request #2",
  ])("rejects %j with description-forbidden", (header) => {
    expect(ruleOf(header)).toBe("description-forbidden");
  });

  it("reports the header, rule id, expected format, and an example", () => {
    const verdict = validateCommitMessage("feat: Add parameterized SQL generation", "strict");
    if (verdict.ok) throw new Error("expected a rejection");
    expect(verdict.message).toContain("error: commit message rejected (description-case)");
    expect(verdict.message).toContain('"feat: Add parameterized SQL generation"');
    expect(verdict.message).toContain(
      "expected: <type>: <description>   types: feat, fix, chore, docs   or release(vX.Y.Z)",
    );
    expect(verdict.message).toContain("example:  feat: add parameterized SQL generation");
  });
});
