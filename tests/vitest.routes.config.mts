import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("..", import.meta.url));

// HTTP route/SEO checks against `next start`.
// Requires a production build (`npm run build`), or set ROUTE_BASE_URL to probe a running server.
export default defineConfig({
  root,
  resolve: {
    alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/routes/**/*.test.ts"],
    globalSetup: ["tests/routes/server.ts"],
    // One server, sequential files: keeps "first request" assertions meaningful.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 90_000,
  },
});
