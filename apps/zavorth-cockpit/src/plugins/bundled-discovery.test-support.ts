// Shared cleanup for bundled-discovery real-state test roots.
import fs from "node:fs/promises";
import { closeZavorthStateDatabaseByPathAsync } from "../state/zavorth-state-db-cache.js";
import { resolveZavorthStateSqlitePath } from "../state/zavorth-state-db.paths.js";

/**
 * Removes a temporary ZAVORTH_STATE_DIR root after draining its database
 * workers and closing cached handles. The plugins project runs isolate:false, so an open handle
 * would leak into later files, and Windows cannot delete open database files.
 */
export async function removeBundledDiscoveryStateRoot(stateDir: string): Promise<void> {
  await closeZavorthStateDatabaseByPathAsync(
    resolveZavorthStateSqlitePath({ ZAVORTH_STATE_DIR: stateDir } as NodeJS.ProcessEnv),
  );
  await fs.rm(stateDir, { recursive: true, force: true });
}
