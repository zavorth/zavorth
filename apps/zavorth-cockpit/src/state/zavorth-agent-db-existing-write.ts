import type { EngineConnection } from "../infra/sql-connection.js";
import { extractSqliteTableSchema } from "../infra/sqlite-schema-sql.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db-contract.js";
import { runExistingZavorthStateWriteTransaction } from "./zavorth-state-db-existing-write.js";
import type { ZavorthStateLeaseContext } from "./zavorth-state-lease-context.js";
import { getZavorthDatabaseMaintenanceScope } from "./zavorth-state-maintenance-context.js";
import { ZAVORTH_STATE_SCHEMA_SQL } from "./zavorth-state-schema.js";

const existingAgentLeaseSchema = ["schema_meta", "state_leases", "agent_database_leases"]
  .map((table) =>
    extractSqliteTableSchema(ZAVORTH_STATE_SCHEMA_SQL, table, {
      endMarker: ") STRICT;",
      errorMessage: "Existing agent lease schema is unavailable.",
    }),
  )
  .join("\n");

export function withExistingAgentLeaseWrite<T>(
  maintenance: ZavorthStateLeaseContext,
  options: ZavorthStateDatabaseOptions,
  operation: (db: EngineConnection) => T,
): T {
  return runExistingZavorthStateWriteTransaction(
    ({ db }) => {
      maintenance.assertOwnedInTransaction(db);
      const result = operation(db);
      maintenance.assertOwnedInTransaction(db);
      return result;
    },
    options,
    {
      operationLabel: "agent.database.maintenance.admission",
      schemaSql: existingAgentLeaseSchema,
      integrityCheck: getZavorthDatabaseMaintenanceScope()?.sqliteIntegrityCheck,
      // Maintenance must drain published lease schemas before first-use provenance is added.
      schemaCompatibility: { allowedMissingColumns: ["agent_database_leases.provenance"] },
    },
  );
}
