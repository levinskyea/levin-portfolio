// Bug-exploration checks (bugfix.md 1.1, 1.5, 1.6, 1.7, 1.11, 1.15).
// These describe the expected behavior and failed on the unfixed code.
import { describe, expect, it } from "vitest";
import { projects } from "@/lib/data";
import { canonicalHref, expectRoute, h1Text, probe } from "./probe";

const SITE = "https://www.levinskye.com";
const HERO_MARKER = 'id="hero"';
const SECTION_ALIASES = [
  "projects",
  "experience",
  "skills",
  "dashboard",
  "etl-demo",
  "contact",
];

describe("routing", () => {
  it("/etl-demo serves the home document, not the standalone ETL page (1.1)", async () => {
    await expectRoute("/etl-demo", {
      status: 200,
      contains: [HERO_MARKER],
      notContains: ["ETL Pipeline Demo</h1>"],
    });
  });

  it("Image Optimization API is disabled (1.10 hardening)", async () => {
    const { status } = await probe("/_next/image?url=%2Ficon.png&w=64&q=75");
    expect(status).toBe(404);
  });

  it.each(["/projects/Scallop", "/projects/random-page", "/project/salmon"])(
    "%s returns 404 on first request (1.7)",
    async (path) => {
      await expectRoute(path, { status: 404, contains: ["Page not found"] });
    },
  );
});

describe("sitemap.xml (1.5)", () => {
  it("lists the home URL and one URL per project, without section aliases", async () => {
    const { status, html: xml } = await probe("/sitemap.xml");
    expect(status).toBe(200);

    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toContain(SITE);
    for (const p of projects)
      expect(locs).toContain(`${SITE}/projects/${p.slug}`);
    for (const s of SECTION_ALIASES) expect(locs).not.toContain(`${SITE}/${s}`);
    expect(locs).toHaveLength(1 + projects.length);
  });
});

describe("canonical URLs (1.6)", () => {
  it.each(["/", ...SECTION_ALIASES.map((s) => `/${s}`)])(
    "%s is canonical to the home page",
    async (path) => {
      const { html } = await probe(path);
      expect(canonicalHref(html)).toMatch(new RegExp(`^${SITE}/?$`));
    },
  );

  it.each(projects.map((p) => p.slug))(
    "/projects/%s is canonical to itself",
    async (slug) => {
      const { html } = await probe(`/projects/${slug}`);
      expect(canonicalHref(html)).toBe(`${SITE}/projects/${slug}`);
    },
  );
});

describe("home document content", () => {
  it("hero <h1> contains the full name as text (1.11)", async () => {
    const { html } = await probe("/");
    expect(h1Text(html)).toContain("Levin Skye Aligway");
  });

  it("resume link href is percent-encoded and resolves (1.15)", async () => {
    const { html } = await probe("/");
    expect(html).toContain('href="/Levin%20Skye_Aligway_Resume.pdf"');
    expect(html).not.toContain('href="/Levin Skye_Aligway_Resume.pdf"');

    const pdf = await probe("/Levin%20Skye_Aligway_Resume.pdf");
    expect(pdf.status).toBe(200);
  });
});
