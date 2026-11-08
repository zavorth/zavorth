import type { DatabaseSync } from "node:sqlite";
import { readSqliteDatabaseIntegrityVerification } from "../infra/sqlite-database-admission.js";
import {
  admitSqliteSchema,
  getAdmittedSqliteSchemaFacts,
  isSqliteSchemaAdmissionCold,
} from "../infra/sqlite-schema-facts.js";
import { assertCanonicalSessionValidationSchema } from "./zavorth-agent-canonical-validation-schema.js";
import { registerZavorthAgentDatabaseIdentity } from "./zavorth-agent-db-identity.js";
import { setZavorthAgentDatabaseValidation } from "./zavorth-agent-db-validation-cache.js";

/** Publish completed canonical schema admission from the still-open maintenance handle. */
export function admitZavorthAgentDatabaseSchema(
  db: DatabaseSync,
  options: { agentId: string; path: string },
): DatabaseSync | undefined {
  // Quick migration coverage cannot satisfy the next runtime full-integrity gate.
  if (
    db.location() &&
    readSqliteDatabaseIntegrityVerification(db) &&
    (isSqliteSchemaAdmissionCold(db) || getAdmittedSqliteSchemaFacts(db))
  ) {
    admitSqliteSchema(db);
    assertCanonicalSessionValidationSchema(db);
    registerZavorthAgentDatabaseIdentity(db);
    setZavorthAgentDatabaseValidation({ db, ...options });
    return db;
  }
  return undefined;
}
