import {
  MEDIA_ROWS_MIGRATION_META_KEY,
  ZAVORTH_AGENT_SCHEMA_VERSION,
} from "../state/zavorth-agent-db-contract.js";
import { retainZavorthAgentDatabaseReadOnly } from "../state/zavorth-agent-db-readonly.js";
import type { DB as ZavorthAgentKyselyDatabase } from "../state/zavorth-agent-db.generated.js";
import type { ZavorthStateLeaseContext } from "../state/zavorth-state-lease.js";
import { requireNativeDatabaseFile } from "./database-engine/physical-facts.js";
import { executeSqliteQueryTakeFirstSync, getNodeSqliteKysely } from "./kysely-sync.js";
import type { EngineConnection } from "./sql-connection.js";
import { resolveSqliteInspectionSignal } from "./sqlite-readonly-worker.js";
import { mediaRowsNeedMigration } from "./state-migrations.media-persistence-database.js";
import { transformMediaArchiveContent } from "./state-migrations.media-persistence-transform.js";
import { transcriptDirectiveArchivesNeedMigration } from "./state-migrations.transcript-directives-archives.js";

export function hasMediaRowsMigrationReceipt(database: EngineConnection): boolean {
  const db = getNodeSqliteKysely<Pick<ZavorthAgentKyselyDatabase, "schema_meta">>(database);
  return Boolean(
    executeSqliteQueryTakeFirstSync(
      database,
      db
        .selectFrom("schema_meta")
        .select("schema_version")
        .where("meta_key", "=", MEDIA_ROWS_MIGRATION_META_KEY),
    ),
  );
}

export async function inspectPostgresMediaPersistence(params: {
  agentId: string;
  env: NodeJS.ProcessEnv;
  pathname: string;
  migratedFromVersion?: number;
  maintenance: Pick<ZavorthStateLeaseContext, "signal">;
}) {
  const retained = retainZavorthAgentDatabaseReadOnly({
    agentId: params.agentId,
    path: params.pathname,
    env: params.env,
  });
  if (!retained.found) {
    throw new Error(`Agent database is unavailable for media inspection: ${params.pathname}`);
  }
  try {
    const database = retained.database.db;
    const initialVersion = params.migratedFromVersion ?? ZAVORTH_AGENT_SCHEMA_VERSION;
    const deferred = initialVersion < ZAVORTH_AGENT_SCHEMA_VERSION;
    if (
      !deferred &&
      ((!hasMediaRowsMigrationReceipt(database) &&
        (await mediaRowsNeedMigration(database, params.pathname, {
          signal: resolveSqliteInspectionSignal(params.maintenance.signal),
        }))) ||
        (await transcriptDirectiveArchivesNeedMigration(
          database,
          { generation: "", sessionId: "" },
          transformMediaArchiveContent,
        )))
    ) {
      // Healthy PostgreSQL history needs no native schema or backup work.
      requireNativeDatabaseFile("postgres", "repair");
    }
    return {
      deferred,
      rewrittenSessions: 0,
      rewrittenTrajectoryRows: 0,
      rewrittenArchives: 0,
      warnings: [],
      initialVersion,
      finalVersion: ZAVORTH_AGENT_SCHEMA_VERSION,
    };
  } finally {
    retained.claim.release();
  }
}
