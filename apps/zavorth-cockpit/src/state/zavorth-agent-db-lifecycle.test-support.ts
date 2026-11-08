import { afterEach } from "vitest";
import { createTempDirTracker } from "../../test/helpers/temp-dir.js";
import {
  closeZavorthAgentDatabasesAsync,
  closeZavorthAgentDatabasesForTest,
} from "./zavorth-agent-db-lifecycle.js";
import {
  closeZavorthStateDatabaseAsync,
  closeZavorthStateDatabaseForTest,
} from "./zavorth-state-db.js";

/** Release callers before native handles, and native handles before their files. */
export function useAgentDatabaseDirectories(beforeClose: () => void | Promise<void> = () => {}) {
  const directories = createTempDirTracker();
  afterEach(async () => {
    await beforeClose();
    await closeZavorthAgentDatabasesAsync();
    closeZavorthAgentDatabasesForTest();
    await closeZavorthStateDatabaseAsync();
    closeZavorthStateDatabaseForTest();
    directories.cleanup();
  });
  return directories;
}
