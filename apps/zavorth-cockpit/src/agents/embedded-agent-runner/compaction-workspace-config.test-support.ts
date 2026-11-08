import type { ZavorthConfig } from "../../config/types.zavorth.js";

export function createWorkspaceCompactionConfig(): ZavorthConfig {
  return {
    agents: {
      defaults: {
        compaction: {
          mode: "safeguard",
          postCompactionSections: ["Compaction fixture"],
          recentTurnsPreserve: 0,
          qualityGuard: { enabled: false },
        },
      },
    },
  };
}
