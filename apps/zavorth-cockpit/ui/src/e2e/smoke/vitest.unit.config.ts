import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { controlUiSolidPlugin } from "../../../config/control-ui-solid.ts";
import { controlUiLocaleModulesPlugin } from "../../../config/control-ui-locales.ts";
import {
  resolveSourcePackageAliasesForVite,
  resolveExternalPackageAliasesForVite,
  resolveTsconfigPathAliasesForVite,
} from "../../../vite.config.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(here, "../.."),
  plugins: [controlUiSolidPlugin() as any, controlUiLocaleModulesPlugin() as any],
  resolve: {
    alias: [
      ...resolveExternalPackageAliasesForVite(),
      ...resolveSourcePackageAliasesForVite(),
      ...resolveTsconfigPathAliasesForVite(),
    ],
  },
  test: {
    environment: "jsdom",
    setupFiles: [path.resolve(here, "../../test-helpers/dom.setup.ts")],
    testTimeout: 30_000,
    hookTimeout: 15_000,
    isolate: false,
    pool: "threads",
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: [
      "**/*.e2e.test.ts",
      "**/*.e2e.test.tsx",
      "**/*.browser.test.ts",
      "**/*.browser.test.tsx",
      "**/node_modules/**",
    ],
  },
});
