import { describe, expect, it } from "vitest";
import {
  compareSemver,
  formatSemver,
  parseSemver,
} from "../../../scripts/git/semver.mts";

describe("parseSemver", () => {
  it("parses a plain MAJOR.MINOR.PATCH string", () => {
    expect(parseSemver("1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(parseSemver("0.0.0")).toEqual({ major: 0, minor: 0, patch: 0 });
    expect(parseSemver("10.20.30")).toEqual({ major: 10, minor: 20, patch: 30 });
  });

  it("rejects leading zeros", () => {
    expect(parseSemver("01.0.0")).toBeNull();
    expect(parseSemver("1.00.0")).toBeNull();
    expect(parseSemver("1.0.01")).toBeNull();
  });

  it("rejects a v prefix", () => {
    expect(parseSemver("v1.0.0")).toBeNull();
  });

  it("rejects surrounding or inner whitespace", () => {
    expect(parseSemver(" 1.0.0")).toBeNull();
    expect(parseSemver("1.0.0\n")).toBeNull();
    expect(parseSemver("1. 0.0")).toBeNull();
  });

  it("rejects prerelease and build suffixes", () => {
    expect(parseSemver("1.0.0-rc.1")).toBeNull();
    expect(parseSemver("1.0.0+build.5")).toBeNull();
  });

  it("rejects incomplete versions", () => {
    expect(parseSemver("1.0")).toBeNull();
    expect(parseSemver("")).toBeNull();
  });

  it("rejects parts that are not safe integers", () => {
    expect(parseSemver("9007199254740992.0.0")).toBeNull();
    expect(parseSemver("9007199254740991.0.0")).toEqual({
      major: Number.MAX_SAFE_INTEGER,
      minor: 0,
      patch: 0,
    });
  });
});

describe("formatSemver", () => {
  it("formats as MAJOR.MINOR.PATCH", () => {
    expect(formatSemver({ major: 0, minor: 1, patch: 0 })).toBe("0.1.0");
    expect(formatSemver({ major: 12, minor: 3, patch: 45 })).toBe("12.3.45");
  });
});

describe("compareSemver", () => {
  const v = (s: string) => {
    const parsed = parseSemver(s);
    if (parsed === null) throw new Error(`invalid test version ${s}`);
    return parsed;
  };

  it("returns 0 for equal versions", () => {
    expect(compareSemver(v("1.2.3"), v("1.2.3"))).toBe(0);
  });

  it("orders by major, then minor, then patch", () => {
    expect(compareSemver(v("1.0.0"), v("2.0.0"))).toBe(-1);
    expect(compareSemver(v("2.0.0"), v("1.9.9"))).toBe(1);
    expect(compareSemver(v("1.2.0"), v("1.10.0"))).toBe(-1);
    expect(compareSemver(v("1.2.10"), v("1.2.9"))).toBe(1);
    expect(compareSemver(v("0.1.0"), v("0.1.1"))).toBe(-1);
  });
});
