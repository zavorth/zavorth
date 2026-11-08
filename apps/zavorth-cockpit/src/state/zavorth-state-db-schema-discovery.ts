import { existsSync } from "node:fs";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { openSqliteReadOnlyDatabase } from "../infra/sqlite-snapshot-source.js";
import { hasUpdateDoctorMigrationCapture } from "../infra/update-doctor-migration-attribution.js";
import type {
  ZavorthStateDatabaseOptions,
  ZavorthStateDatabaseSchemaMigration,
} from "./zavorth-state-db-contract.js";
import { isStatePostgres } from "./zavorth-state-db-engine.js";
import {
  withExistingZavorthStateDatabaseArtifactPreservingReadOnly,
  withExistingZavorthStateDatabaseArtifactPreservingReadOnlyAsync,
} from "./zavorth-state-db-readonly.js";
import { detectZavorthStateDatabaseSchemaMigrationsFromDatabase } from "./zavorth-state-db-schema-repair.js";
import { resolveDatabasePath } from "./zavorth-state-db.paths.js";

/** Doctor prepares its private source before entering synchronous schema inspection. */
export async function detectZavorthStateDatabaseSchemaMigrationsAsync(
  options: ZavorthStateDatabaseOptions = {},
): Promise<ZavorthStateDatabaseSchemaMigration[]> {
  const pathname = resolveDatabasePath(options);
  return (
    (await withExistingZavorthStateDatabaseArtifactPreservingReadOnlyAsync(
      ({ db }) =>
        isPostgresSqlConnection(db)
          ? []
          : detectZavorthStateDatabaseSchemaMigrationsFromDatabase(db, pathname),
      { ...options, path: pathname },
    )) ?? []
  );
}

export function detectZavorthStateDatabaseSchemaMigrations(
  options: ZavorthStateDatabaseOptions = {},
  behavior: { artifactPreservingReadOnly?: boolean } = {},
): ZavorthStateDatabaseSchemaMigration[] {
  const pathname = resolveDatabasePath(options);
  if (!existsSync(pathname)) {
    return [];
  }
  if (
    isStatePostgres() ||
    behavior.artifactPreservingReadOnly ||
    hasUpdateDoctorMigrationCapture()
  ) {
    return (
      withExistingZavorthStateDatabaseArtifactPreservingReadOnly(
        ({ db }) => {
          if (isPostgresSqlConnection(db)) {
            // PostgreSQL's engine owner admits its migrations; these inspect legacy SQLite layouts.
            return [];
          }
          return detectZavorthStateDatabaseSchemaMigrationsFromDatabase(db, pathname);
        },
        { ...options, path: pathname },
      ) ?? []
    );
  }
  const db = openSqliteReadOnlyDatabase(pathname, { readOnly: true });
  try {
    return detectZavorthStateDatabaseSchemaMigrationsFromDatabase(db, pathname);
  } finally {
    db.close();
  }
}
