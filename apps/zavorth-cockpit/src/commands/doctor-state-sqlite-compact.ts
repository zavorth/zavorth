import fs from "node:fs";
import { resolveSqliteDatabaseFilePaths } from "../infra/sqlite-files.js";
import { clearZavorthDatabaseQuarantine } from "../state/zavorth-quarantine-store.js";
import {
  assertZavorthStateDatabaseForMaintenance,
  clearZavorthStateDatabaseOpenFailure,
  ensureZavorthStatePermissions,
  isZavorthStateDatabaseOpen,
} from "../state/zavorth-state-db.js";
import { resolveZavorthStateSqlitePath } from "../state/zavorth-state-db.paths.js";
import { assertZavorthStateWriteAllowed } from "../state/zavorth-state-ownership.js";
import { compactDoctorSqliteFile } from "./doctor-sqlite-compact.js";
import { withDoctorSqliteMaintenanceLock } from "./doctor-sqlite-maintenance-lock.js";

/** Compact only the canonical shared state database resolved for this invocation. */
export async function runDoctorStateSqliteCompact(options: { env?: NodeJS.ProcessEnv } = {}) {
  const env = options.env ?? process.env;
  const sqlitePath = resolveZavorthStateSqlitePath(env);
  const stat = fs.lstatSync(sqlitePath, { throwIfNoEntry: false });
  if (!stat) {
    return {
      mode: "compact" as const,
      path: sqlitePath,
      reason: "missing" as const,
      skipped: true as const,
    };
  }
  if (!stat.isFile()) {
    throw new Error(`Zavorth state database is not a regular file: ${sqlitePath}`);
  }
  return await withDoctorSqliteMaintenanceLock({
    env,
    operation: "state SQLite compaction",
    protectedPaths: resolveSqliteDatabaseFilePaths(sqlitePath),
    run: (authority) => {
      authority.assertCurrent();
      if (isZavorthStateDatabaseOpen()) {
        throw new Error(
          "The shared Zavorth state database is already open in this process. Stop Zavorth and retry.",
        );
      }

      const compact = compactDoctorSqliteFile({
        afterSuccess: () => {
          if (!clearZavorthDatabaseQuarantine(sqlitePath, { env })) {
            throw new Error(
              `Zavorth state database ${sqlitePath} was compacted, but its persisted quarantine record could not be cleared. Rerun zavorth doctor --fix so the database is not refused again.`,
            );
          }
          clearZavorthStateDatabaseOpenFailure(sqlitePath);
          ensureZavorthStatePermissions(sqlitePath, env);
        },
        sqlitePath,
        validateBeforeMutation: (database) => {
          authority.assertCurrent();
          assertZavorthStateWriteAllowed({ database, databasePath: sqlitePath, env });
          assertZavorthStateDatabaseForMaintenance(database, { pathname: sqlitePath });
        },
      });
      return {
        ...compact,
        mode: "compact" as const,
        path: sqlitePath,
        skipped: false as const,
      };
    },
  });
}
