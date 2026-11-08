import { vi } from "vitest";
import { closeZavorthStateDatabaseForTest } from "../../state/zavorth-state-db.js";

export function cleanupUpdateCommandTest() {
  closeZavorthStateDatabaseForTest();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
}
