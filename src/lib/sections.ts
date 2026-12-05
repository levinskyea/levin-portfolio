export type SectionId = "projects" | "dashboard" | "skills" | "experience" | "contact" | "etl-demo";

/** Canonical list of home-page sections. `next.config.js` rewrites must match (see tests/unit/sections.test.ts). */
export const SECTIONS: SectionId[] = [
  "projects",
  "dashboard",
  "skills",
  "experience",
  "contact",
  "etl-demo"
];

export function isSectionId(value: string): value is SectionId {
  return (SECTIONS as string[]).includes(value);
}

/** True for `/` and every section alias (`/skills`, `/etl-demo`, ...), which all render the home page. */
export function isHomePath(pathname: string): boolean {
  return pathname === "/" || (pathname.startsWith("/") && isSectionId(pathname.slice(1)));
}
