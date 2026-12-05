/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server in .next/standalone for the Docker image (see Dockerfile).
  output: "standalone",
  // next/image is not used. Disabling optimization makes /_next/image return 404,
  // which removes the Image Optimization API attack surface flagged by npm audit on 14.x.
  images: { unoptimized: true },
  async rewrites() {
    // Section aliases render the home page. Keep in sync with SECTIONS in src/lib/sections.ts
    // (guarded by tests/unit/sections.test.ts).
    const sections = [
      "projects",
      "dashboard",
      "skills",
      "experience",
      "contact",
      "etl-demo",
    ];
    return sections.map((s) => ({
      source: `/${s}`,
      destination: "/",
    }));
  },
};

module.exports = nextConfig;
