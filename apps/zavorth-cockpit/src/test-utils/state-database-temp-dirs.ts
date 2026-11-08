import { afterEach, vi } from "vitest";
import { useAutoCleanupTempDirTracker } from "../../test/helpers/temp-dir.js";
import {
  closeZavorthStateDatabaseAsync,
  closeZavorthStateDatabaseForTest,
} from "../state/zavorth-state-db.js";

export function useStateDatabaseTempDirs() {
  return useAutoCleanupTempDirTracker((cleanup) =>
    afterEach(async () => {
      vi.restoreAllMocks();
      await closeZavorthStateDatabaseAsync();
      closeZavorthStateDatabaseForTest();
      cleanup();
    }),
  );
}
