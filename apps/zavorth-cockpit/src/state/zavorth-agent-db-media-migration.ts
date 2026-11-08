import type { DatabaseSync } from "node:sqlite";
import type { SqliteIntegrityOperation } from "../infra/sqlite-integrity.js";
import { readSqliteUserVersion } from "../infra/sqlite-user-version.js";
import { configureSqlitePreSchemaPragmas } from "../infra/sqlite-wal.js";
import { normalizeAgentId } from "../routing/session-key.js";
import {
  AGENT_MEDIA_SCHEMA_VERSION,
  type ZavorthAgentDatabaseOptions,
} from "./zavorth-agent-db-contract.js";
import * as maintenanceAuthority from "./zavorth-agent-db-lease.js";
import {
  assertExistingAgentSchemaOwner,
  readExistingAgentSchemaMeta,
} from "./zavorth-agent-db-schema-helpers.js";
import {
  agentDatabaseIntegrityBeforeMutationSteps,
  ensureZavorthAgentSchema,
} from "./zavorth-agent-db-schema.js";
import { assertSupportedAgentMigrationSchemas } from "./zavorth-agent-db-session-migrations.js";
import { resolveZavorthAgentSqlitePath } from "./zavorth-agent-db.paths.js";
import { ZAVORTH_SQLITE_BUSY_TIMEOUT_MS } from "./zavorth-state-db-contract.js";

/** Upgrade older owned databases to the structural schema required by the media cutover. */
export function* migrateZavorthAgentDatabaseToMediaPrerequisiteSchemaSteps(
  db: DatabaseSync,
  options: ZavorthAgentDatabaseOptions & { integrityCheck?: "quick" | "full" },
): SqliteIntegrityOperation<void> {
  const targetVersion = AGENT_MEDIA_SCHEMA_VERSION - 1;
  const userVersion = readSqliteUserVersion(db);
  if (userVersion > targetVersion) {
    return;
  }
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveZavorthAgentSqlitePath({ ...options, agentId });
  assertExistingAgentSchemaOwner(readExistingAgentSchemaMeta(db), agentId, pathname);
  assertSupportedAgentMigrationSchemas(db, pathname, userVersion);
  if (db.location()) {
    maintenanceAuthority.invalidateZavorthAgentDatabaseIntegrityBeforeMutation(pathname);
  }
  yield* agentDatabaseIntegrityBeforeMutationSteps(
    db,
    agentId,
    pathname,
    undefined,
    undefined,
    false,
    false,
    options.integrityCheck,
  );
  configureSqlitePreSchemaPragmas(db, {
    busyTimeoutMs: ZAVORTH_SQLITE_BUSY_TIMEOUT_MS,
  });
  ensureZavorthAgentSchema(
    db,
    agentId,
    pathname,
    targetVersion,
    undefined,
    undefined,
    false,
    options.integrityCheck,
  );
}
