import { vi } from "vitest";
import { clearConfigCache } from "../config/config.js";
import { closeZavorthAgentDatabasesForTest } from "../state/zavorth-agent-db.js";
import {
  closeZavorthStateDatabaseAsync,
  closeZavorthStateDatabaseForTest,
} from "../state/zavorth-state-db.js";
import { tempDirs } from "./setup-inference-activate.test-support.js";

export async function resetSetupInferenceState() {
  closeZavorthAgentDatabasesForTest();
  await closeZavorthStateDatabaseAsync();
  closeZavorthStateDatabaseForTest();
  tempDirs.cleanup();
  clearConfigCache();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
}
