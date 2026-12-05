import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL, buildMailto } from "@/lib/contact";

function parse(mailto: string) {
  const url = new URL(mailto);
  return {
    protocol: url.protocol,
    to: decodeURIComponent(url.pathname),
    subject: url.searchParams.get("subject") ?? "",
    body: url.searchParams.get("body") ?? "",
  };
}

describe("buildMailto (2.8, 2.9)", () => {
  it("addresses the canonical contact email", () => {
    expect(CONTACT_EMAIL).toBe("levinskyebenatiro@gmail.com");
    const parsed = parse(buildMailto("Ada", "ada@example.com", "Hello"));
    expect(parsed.protocol).toBe("mailto:");
    expect(parsed.to).toBe("levinskyebenatiro@gmail.com");
    expect(parsed.subject).toContain("Ada");
    expect(parsed.body).toContain("ada@example.com");
    expect(parsed.body).toContain("Hello");
  });

  it("encodes characters that would otherwise break the URL", () => {
    const mailto = buildMailto("A&B", "x+y@example.com", "50% off?\n#1 = yes");
    expect(mailto).not.toMatch(/[\s#]/);
    const parsed = parse(mailto);
    expect(parsed.subject).toContain("A&B");
    expect(parsed.body).toContain("x+y@example.com");
    expect(parsed.body).toContain("50% off?\n#1 = yes");
  });

  // Property 1: mailto round trip (design.md). Well-formed Unicode strings only:
  // encodeURIComponent rejects lone surrogates by spec.
  it("round-trips name, email, and message verbatim for arbitrary input", () => {
    const text = fc.string({ unit: "grapheme", maxLength: 200 });
    fc.assert(
      fc.property(text, text, text, (name, email, message) => {
        const parsed = parse(buildMailto(name, email, message));
        expect(parsed.to).toBe(CONTACT_EMAIL);
        expect(parsed.subject).toContain(name);
        expect(parsed.body).toContain(name);
        expect(parsed.body).toContain(email);
        expect(parsed.body).toContain(message);
      }),
      { numRuns: 200 },
    );
  });
});
