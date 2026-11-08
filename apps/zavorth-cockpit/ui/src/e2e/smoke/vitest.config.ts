import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  test: {
    environment: "node",
    testTimeout: 90_000,
    hookTimeout: 30_000,
    isolate: false,
    pool: "threads",
    include: ["**/*.e2e.ts"],
  },
});
