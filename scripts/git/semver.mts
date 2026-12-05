/** A release version: MAJOR.MINOR.PATCH with no prerelease or build suffix. */
export interface Semver {
  major: number;
  minor: number;
  patch: number;
}

const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/**
 * Parses an exact `MAJOR.MINOR.PATCH` string. Returns null for leading zeros,
 * a `v` prefix, whitespace, prerelease/build suffixes, or parts that are not
 * safe integers.
 */
export function parseSemver(text: string): Semver | null {
  const match = SEMVER_PATTERN.exec(text);
  if (match === null) return null;
  const [major, minor, patch] = [match[1], match[2], match[3]].map(Number);
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null;
  }
  return { major, minor, patch };
}

/** Formats a Semver as `MAJOR.MINOR.PATCH`. */
export function formatSemver(v: Semver): string {
  return `${v.major}.${v.minor}.${v.patch}`;
}

/** Compares two Semvers lexicographically on (major, minor, patch). */
export function compareSemver(a: Semver, b: Semver): -1 | 0 | 1 {
  const pairs: Array<[number, number]> = [
    [a.major, b.major],
    [a.minor, b.minor],
    [a.patch, b.patch],
  ];
  for (const [x, y] of pairs) {
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}
