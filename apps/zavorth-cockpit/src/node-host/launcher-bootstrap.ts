// Bootstrap policy is bundled separately so executable selection never loads runtime state.
import path from "node:path";
import { applyCliProfileEnv, parseCliProfileArgs } from "../cli/profile.js";
import { resolveStateDir } from "../config/state-dir.js";
import { loadGlobalRuntimeDotEnvFilesCore } from "../infra/dotenv-global-core.js";

export { compareZavorthReleaseVersions } from "../infra/npm-registry-spec.js";
export { resolveZavorthStateSqlitePath } from "../state/zavorth-state-db.paths.js";
export { watchNodeHostParentStdin } from "./launcher-client.js";

export function resolveNodeHostLauncherStateDir(
  argv: string[],
  inheritedEnv: NodeJS.ProcessEnv,
): string | null {
  const parsed = parseCliProfileArgs(argv);
  if (!parsed.ok) {
    return null;
  }
  const env = { ...inheritedEnv };
  if (parsed.profile) {
    applyCliProfileEnv({ profile: parsed.profile, env });
  }
  // Workspace dotenv cannot set ZAVORTH_* selectors. Snapshot global paths once,
  // and leave the actual child's environment loading and precedence unchanged.
  loadGlobalRuntimeDotEnvFilesCore({
    env,
    stateEnvPath: path.join(resolveStateDir(env), ".env"),
    onWarning: (message) => process.stderr.write(`zavorth: ${message}\n`),
  });
  return resolveStateDir(env);
}
