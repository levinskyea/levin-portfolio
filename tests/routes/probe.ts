import { expect, inject } from "vitest";

export interface ProbeResult {
  status: number;
  location: string | null;
  html: string;
}

/** Request a path from the server under test without following redirects. */
export async function probe(path: string): Promise<ProbeResult> {
  const res = await fetch(`${inject("baseUrl")}${path}`, { redirect: "manual" });
  return {
    status: res.status,
    location: res.headers.get("location"),
    html: await res.text(),
  };
}

export interface RouteExpectation {
  status: number;
  /** Expected redirect target path (compared without origin). */
  location?: string;
  contains?: string[];
  notContains?: string[];
}

/** Probe a path and assert status, redirect target, and HTML substrings. */
export async function expectRoute(path: string, expected: RouteExpectation): Promise<ProbeResult> {
  const result = await probe(path);
  expect(result.status, `status for ${path}`).toBe(expected.status);

  if (expected.location !== undefined) {
    const target = result.location ? new URL(result.location, inject("baseUrl")).pathname : null;
    expect(target, `redirect target for ${path}`).toBe(expected.location);
  }
  for (const s of expected.contains ?? []) {
    expect(result.html, `${path} should contain ${s}`).toContain(s);
  }
  for (const s of expected.notContains ?? []) {
    expect(result.html, `${path} should not contain ${s}`).not.toContain(s);
  }
  return result;
}

/** Text content of the first <h1>, with tags stripped and whitespace collapsed. */
export function h1Text(html: string): string {
  const match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (!match) return "";
  return match[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

/** href of <link rel="canonical">, or null if absent. */
export function canonicalHref(html: string): string | null {
  const tag = html.match(/<link\b[^>]*rel="canonical"[^>]*>/i)?.[0];
  return tag?.match(/href="([^"]*)"/i)?.[1] ?? null;
}

/** All opening <a> tags in the document. */
export function anchorTags(html: string): string[] {
  return html.match(/<a\b[^>]*>/gi) ?? [];
}
