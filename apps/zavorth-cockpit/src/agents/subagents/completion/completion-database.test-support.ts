import { afterEach, beforeEach, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../../../test/helpers/temp-dir.js";
import { resolvePreferredZavorthTmpDir } from "../../../infra/tmp-zavorth-dir.js";
import {
  closeZavorthStateDatabaseAsync,
  closeZavorthStateDatabaseForTest,
  openZavorthStateDatabase,
  type ZavorthStateDatabase,
} from "../../../state/zavorth-state-db.js";
import { subagentRuns } from "../registry/subagent-registry-memory.js";
import { admitCompletionFixtureDatabase } from "./subagent-completion-admission.test-helpers.js";

export function useCompletionDatabase(prefix: string, closed?: () => void) {
  let database: ZavorthStateDatabase;
  const tempDirs = useAutoCleanupTempDirTracker(afterEach);
  beforeEach(async () => {
    vi.stubEnv("ZAVORTH_STATE_DIR", tempDirs.make(prefix, resolvePreferredZavorthTmpDir()));
    database = openZavorthStateDatabase();
    await admitCompletionFixtureDatabase();
  });
  afterEach(async () => {
    await closeZavorthStateDatabaseAsync();
    closed?.();
    subagentRuns.clear();
    closeZavorthStateDatabaseForTest();
    vi.unstubAllEnvs();
  });
  return {
    get value() {
      return database;
    },
    set value(opened: ZavorthStateDatabase) {
      database = opened;
    },
  };
}
