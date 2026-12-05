import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    baseUrl: string;
  }
}

const root = process.cwd();
const PORT = Number(process.env.ROUTE_PORT ?? 3210);
const READY_TIMEOUT_MS = 60_000;

async function waitForServer(baseUrl: string, child: ChildProcess, output: () => string) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`next start exited early (code ${child.exitCode}).\n${output()}`);
    }
    try {
      // robots.txt is static and does not touch the routes under test.
      const res = await fetch(`${baseUrl}/robots.txt`);
      if (res.ok) return;
    } catch {
      // Server not accepting connections yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`next start did not become ready within ${READY_TIMEOUT_MS}ms.\n${output()}`);
}

export default async function setup(project: TestProject) {
  const external = process.env.ROUTE_BASE_URL;
  if (external) {
    project.provide("baseUrl", external.replace(/\/$/, ""));
    return;
  }

  if (!existsSync(path.join(root, ".next", "BUILD_ID"))) {
    throw new Error("No production build found. Run `npm run build` before `npm run test:routes`.");
  }

  const require = createRequire(path.join(root, "package.json"));
  const nextBin = require.resolve("next/dist/bin/next");
  const baseUrl = `http://localhost:${PORT}`;

  let log = "";
  const child = spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => (log += d));
  child.stderr?.on("data", (d) => (log += d));

  try {
    await waitForServer(baseUrl, child, () => log);
  } catch (err) {
    child.kill();
    throw err;
  }

  project.provide("baseUrl", baseUrl);

  return async () => {
    if (child.exitCode !== null) return;
    const exited = new Promise((r) => child.once("exit", r));
    child.kill();
    await exited;
  };
}
