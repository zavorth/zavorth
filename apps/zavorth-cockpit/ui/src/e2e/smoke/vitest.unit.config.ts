import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { controlUiSolidPlugin } from "../../../config/control-ui-solid.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const uiRoot = path.resolve(here, "../../..");

export default defineConfig({
  root: path.resolve(here, "../.."),
  plugins: [controlUiSolidPlugin() as any],
  test: {
    environment: "jsdom",
    testTimeout: 30_000,
    hookTimeout: 15_000,
    isolate: false,
    pool: "threads",
    include: ["**/*.test.ts"],
  },
});
