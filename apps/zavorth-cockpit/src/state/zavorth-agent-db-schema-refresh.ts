import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { settleSqliteDatabaseAdmissionPublication } from "../infra/sqlite-database-admission.js";
import { runSqliteIntegrityOperationSync } from "../infra/sqlite-integrity.js";
import { runSqliteSchemaReadSnapshotSync } from "../infra/sqlite-pinned-read-snapshot.js";
import {
  admitSqliteSchema,
  getAdmittedSqliteSchemaFacts,
  runSqliteReadOperationSync,
} from "../infra/sqlite-schema-facts.js";
import { assertCanonicalSessionValidationSchema } from "./zavorth-agent-canonical-validation-schema.js";
import type { ZavorthAgentDatabase } from "./zavorth-agent-db-contract.js";
import {
  assertSupportedAgentSchemaVersion,
  assertCurrentAgentSchemaMetadata,
  assertCanonicalAgentPersistenceVersion,
  readExistingAgentSchemaMeta,
} from "./zavorth-agent-db-schema-read.js";
import {
  agentDatabaseIntegrityBeforeMutationSteps,
  ensureZavorthAgentSchema,
} from "./zavorth-agent-db-schema.js";
import {
  adoptZavorthAgentDatabaseSchema,
  getZavorthAgentDatabaseValidation,
  invalidateZavorthAgentDatabaseSchema,
  invalidateZavorthAgentDatabaseValidation,
  publishZavorthAgentDatabaseSchema,
  setZavorthAgentDatabaseValidation,
} from "./zavorth-agent-db-validation-cache.js";

/** Re-admit the retained connection without replacing its native generation or lease. */
export function refreshZavorthAgentDatabaseSchema(
  database: ZavorthAgentDatabase,
  assertCurrent: () => void,
) {
  const { db, agentId, path: pathname } = database;
  assertCurrent();
  if (db.isTransaction) {
    throw new Error("Agent schema admission requires a settled writer");
  }
  if (isPostgresSqlConnection(db)) {
    const validation = getZavorthAgentDatabaseValidation(database);
    if (!validation || !adoptZavorthAgentDatabaseSchema(database)) {
      throw new Error("Agent PostgreSQL schema admission changed; reopen the database");
    }
    return validation;
  }
  try {
    const reused = runSqliteReadOperationSync(db, () => {
      assertSupportedAgentSchemaVersion(db, pathname);
      assertCurrentAgentSchemaMetadata(readExistingAgentSchemaMeta(db), agentId, pathname);
      const validation = getZavorthAgentDatabaseValidation(database);
      return validation && adoptZavorthAgentDatabaseSchema(database) ? validation : undefined;
    });
    if (reused) {
      return reused;
    }
    const validation = getZavorthAgentDatabaseValidation(database);
    invalidateZavorthAgentDatabaseSchema(database);
    const convergence = runSqliteIntegrityOperationSync(
      agentDatabaseIntegrityBeforeMutationSteps(
        db,
        agentId,
        pathname,
        undefined,
        undefined,
        Boolean(validation),
      ),
      assertCurrent,
    );
    assertCanonicalAgentPersistenceVersion(db, pathname);
    if (convergence) {
      ensureZavorthAgentSchema(db, agentId, pathname);
    }
    // Integrity admission or same-version repair already checked the runtime schema.
    const refreshed = runSqliteSchemaReadSnapshotSync(db, () => {
      admitSqliteSchema(db);
      assertCanonicalSessionValidationSchema(db);
      assertCurrent();
      if (!validation) {
        return setZavorthAgentDatabaseValidation(database);
      }
      publishZavorthAgentDatabaseSchema(database);
      return validation;
    });
    // The checked pin keeps its catalog local. Share current physical facts before
    // host adoption; the existing validation receipt still fences concurrent DDL.
    getAdmittedSqliteSchemaFacts(db);
    if (!settleSqliteDatabaseAdmissionPublication(db)) {
      throw new Error("Agent schema publication requires a settled connection");
    }
    return refreshed;
  } catch (error) {
    invalidateZavorthAgentDatabaseValidation(pathname);
    throw error;
  }
}
