import type { ZavorthConfig } from "../config/types.zavorth.js";
import { resolveDaemonRuntimePinStorePath } from "../daemon/runtime-pin-store.js";
import { resolveZavorthStateSqlitePath } from "../state/zavorth-state-db.paths.js";
import { migrateLegacyConfigMachineState } from "./state-migrations.config-machine-state.js";
import { migrateDaemonRuntimePins } from "./state-migrations.daemon-runtime-pins.js";
import { createConfigMigrationSources } from "./state-migrations.prelude.js";
import type { LegacyStateMigrationStep } from "./state-migrations.types.js";

export function createConfigMachineStateStep(params: {
  config: ZavorthConfig;
  configPath: string;
  configIncludedPaths: readonly string[];
  stateDir: string;
  env: NodeJS.ProcessEnv;
}): LegacyStateMigrationStep {
  const stateEnv = { ...params.env, ZAVORTH_STATE_DIR: params.stateDir };
  return {
    id: "config-machine-state",
    phase: "shared",
    source: [
      ...createConfigMigrationSources(params.configPath, params.configIncludedPaths),
      { kind: "sqlite", path: resolveZavorthStateSqlitePath(stateEnv) },
    ],
    target: [
      { kind: "sqlite", path: resolveZavorthStateSqlitePath(stateEnv) },
      { kind: "sqlite", path: resolveDaemonRuntimePinStorePath(stateEnv) },
    ],
    requiredness: "conditional",
    reversibility: "checkpoint-required",
    run: async () => {
      const pins = await migrateDaemonRuntimePins(stateEnv);
      if (pins.warnings.length > 0) {
        return pins;
      }
      const config = migrateLegacyConfigMachineState({ config: params.config, env: stateEnv });
      return { changes: [...pins.changes, ...config.changes], warnings: config.warnings };
    },
  };
}
