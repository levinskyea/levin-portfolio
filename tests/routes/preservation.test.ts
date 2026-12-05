// Preservation checks (bugfix.md 3.3, 3.6, 3.8, 3.9, 3.10).
// These passed on the unfixed code and must keep passing after the fixes.
import { describe, expect, it } from "vitest";
import { anchorTags, expectRoute, probe } from "./probe";

describe("project pages (3.6)", () => {
  it.each([
    ["salmon", "SALMON"],
    ["scallop", "SCALLOP"],
  ])("/projects/%s returns 200 with the project title", async (slug, title) => {
    const { html } = await expectRoute(`/projects/${slug}`, { status: 200 });
    const docTitle = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
    expect(docTitle).toContain(title);
    expect(docTitle).toContain("| Levin Skye Aligway");
  });
});

describe("trailing slash (3.8)", () => {
  it("/projects/salmon/ redirects 308 to /projects/salmon", async () => {
    await expectRoute("/projects/salmon/", { status: 308, location: "/projects/salmon" });
  });
});

describe("section deep links (3.3)", () => {
  it.each(["/projects", "/experience", "/skills", "/dashboard", "/contact"])(
    "%s returns 200 and renders the home document",
    async (path) => {
      await expectRoute(path, { status: 200, contains: ['id="hero"', `id="${path.slice(1)}"`] });
    },
  );
});

describe("robots.txt (3.9)", () => {
  it("allows / and references the sitemap", async () => {
    const { status, html } = await probe("/robots.txt");
    expect(status).toBe(200);
    expect(html).toMatch(/User-Agent: \*/i);
    expect(html).toMatch(/Allow: \/\s/);
    expect(html).toContain("Sitemap: https://www.levinskye.com/sitemap.xml");
  });
});

describe("external links (3.10)", () => {
  it.each(["/", "/projects/salmon", "/projects/scallop"])(
    "every target=_blank link on %s has rel=noopener noreferrer",
    async (path) => {
      const { html } = await probe(path);
      const blankLinks = anchorTags(html).filter((a) => a.includes('target="_blank"'));
      expect(blankLinks.length).toBeGreaterThan(0);
      for (const a of blankLinks) expect(a).toContain('rel="noopener noreferrer"');
    },
  );
});
