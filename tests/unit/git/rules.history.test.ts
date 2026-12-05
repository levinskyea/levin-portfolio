import { describe, expect, it } from "vitest";
import {
  formatViolations,
  validateHistory,
} from "../../../scripts/git/rules.mts";
import type { CommitInfo } from "../../../scripts/git/rules.mts";

const sha = (c: string): string => c.repeat(40);

function commit(
  id: string,
  message: string,
  parents: string[] = [sha("0")],
): CommitInfo {
  return { sha: sha(id), parents, message };
}

describe("validateHistory", () => {
  it("returns no violations for an empty list", () => {
    expect(validateHistory([], "strict")).toEqual([]);
  });

  it("returns no violations for clean single-parent commits", () => {
    const commits = [
      commit("a", "feat: add parameterized sql generation"),
      commit("b", "fix: prevent stale asset caching\n\nbody text"),
      commit("c", "release(v0.1.0)"),
    ];
    expect(validateHistory(commits, "strict")).toEqual([]);
  });

  it("accepts a valid root commit with no parents", () => {
    expect(
      validateHistory([commit("a", "chore: init repository", [])], "strict"),
    ).toEqual([]);
  });

  it("reports one merge-commit violation for a merge with a valid message", () => {
    const violations = validateHistory(
      [commit("a", "feat: add contact form", [sha("1"), sha("2")])],
      "strict",
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({
      sha: sha("a"),
      header: "feat: add contact form",
      rule: "merge-commit",
    });
    expect(violations[0].message).toContain("git rebase origin/develop");
  });

  it("reports the merge first, then the message, for a merge with an invalid message", () => {
    const violations = validateHistory(
      [commit("a", "Merge branch 'x' into develop", [sha("1"), sha("2")])],
      "strict",
    );
    expect(violations.map((v) => v.rule)).toEqual([
      "merge-commit",
      "git-default-header",
    ]);
    expect(violations.every((v) => v.header === "Merge branch 'x' into develop")).toBe(true);
  });

  it("reports one violation for an invalid single-parent commit", () => {
    const violations = validateHistory(
      [commit("a", "feat: Add thing")],
      "strict",
    );
    expect(violations).toHaveLength(1);
    expect(violations[0].rule).toBe("description-case");
    expect(violations[0].message).toContain('"feat: Add thing"');
  });

  it("preserves input order across commits", () => {
    const violations = validateHistory(
      [
        commit("a", "wip"),
        commit("b", "feat: add thing"),
        commit("c", "fix: add thing.", [sha("1"), sha("2")]),
        commit("d", "docs: Readme"),
      ],
      "strict",
    );
    expect(violations.map((v) => [v.sha[0], v.rule])).toEqual([
      ["a", "type"],
      ["c", "merge-commit"],
      ["c", "description-period"],
      ["d", "description-case"],
    ]);
  });

  it("uses an empty header for an empty or comment-only message", () => {
    const violations = validateHistory(
      [commit("a", "# only a comment\n")],
      "strict",
    );
    expect(violations).toMatchObject([{ header: "", rule: "empty-message" }]);
  });

  it("rejects fixup commits in strict mode and accepts them in local mode", () => {
    const commits = [commit("a", "fixup! feat: add thing")];
    expect(validateHistory(commits, "strict").map((v) => v.rule)).toEqual([
      "autosquash",
    ]);
    expect(validateHistory(commits, "local")).toEqual([]);
  });
});

describe("formatViolations", () => {
  it("returns an empty string for no violations", () => {
    expect(formatViolations([])).toBe("");
  });

  it("groups by commit with short sha, header, rule ids, summary, and hints", () => {
    const violations = validateHistory(
      [
        commit("a", "Merge branch 'x'", [sha("1"), sha("2")]),
        commit("b", "fixup! feat: add thing"),
      ],
      "strict",
    );
    const text = formatViolations(violations);

    expect(text.startsWith("error: 3 problems in 2 commits")).toBe(true);
    expect(text).toContain(`aaaaaaa "Merge branch 'x'"`);
    expect(text).toContain(`bbbbbbb "fixup! feat: add thing"`);
    expect(text).not.toContain(sha("a"));
    expect(text).toContain("(merge-commit)");
    expect(text).toContain("(git-default-header)");
    expect(text).toContain("(autosquash)");
    expect(text).toContain("hint: merge commits are not allowed");
    expect(text).toContain("hint: squash fixup!/squash!/amend! commits with git rebase --autosquash develop");

    // Each commit header line appears exactly once.
    expect(text.split(`aaaaaaa "Merge branch 'x'"`)).toHaveLength(2);
  });

  it("uses singular wording and no hints for a single message problem", () => {
    const text = formatViolations(
      validateHistory([commit("c", "feat: Add thing")], "strict"),
    );
    expect(text.startsWith("error: 1 problem in 1 commit\n")).toBe(true);
    expect(text).toContain("(description-case)");
    expect(text).not.toContain("hint:");
  });
});
