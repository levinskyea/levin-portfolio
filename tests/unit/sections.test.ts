import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { SECTIONS, isHomePath } from "@/lib/sections";

const require = createRequire(import.meta.url);

describe("isHomePath (2.2)", () => {
  it.each([
    ["/", true],
    ["/projects", true],
    ["/experience", true],
    ["/skills", true],
    ["/dashboard", true],
    ["/etl-demo", true],
    ["/contact", true],
    ["/projects/salmon", false],
    ["/projects/scallop", false],
    ["/project/salmon", false],
    ["/random-page", false],
    ["/Skills", false],
    ["", false],
  ])("isHomePath(%j) === %s", (pathname, expected) => {
    expect(isHomePath(pathname)).toBe(expected);
  });

  it("treats every SECTIONS entry as a home alias", () => {
    for (const s of SECTIONS) expect(isHomePath(`/${s}`)).toBe(true);
  });
});

describe("next.config.js rewrites stay aligned with SECTIONS (2.1, 3.3)", () => {
  it("rewrites exactly the section paths to /", async () => {
    const nextConfig = require("../../next.config.js");
    const rewrites: { source: string; destination: string }[] = await nextConfig.rewrites();

    expect(rewrites.every((r) => r.destination === "/")).toBe(true);
    expect(rewrites.map((r) => r.source).sort()).toEqual(SECTIONS.map((s) => `/${s}`).sort());
  });
});
