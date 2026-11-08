import { flushCompileCache } from "node:module";
import { fileURLToPath } from "node:url";
import { resolveZavorthCliRespawn } from "./cli-invocation.mjs";
import {
  enableZavorthCompileCache,
  resolveZavorthCompileCacheDirectory,
  resolveZavorthCompileCacheRespawnEnv,
} from "./node-compile-cache.mjs";

const directory = resolveZavorthCompileCacheDirectory({
  installRoot: fileURLToPath(new URL(".", import.meta.url)),
  prewarm: true,
});
const respawnEnv = resolveZavorthCompileCacheRespawnEnv({ directory });
if (respawnEnv) {
  const { runRespawnedChild } = await import("./node-runtime-recovery.mjs");
  await runRespawnedChild(
    resolveZavorthCliRespawn({
      entryPath: fileURLToPath(import.meta.url),
      execArgv: [],
      args: [],
      env: respawnEnv,
    }),
  );
} else if (directory) {
  enableZavorthCompileCache({ directory });
  // Import only: do not start a Gateway or read its configuration/state.
  await import("./dist/gateway-prewarm.js");
  flushCompileCache();
}
