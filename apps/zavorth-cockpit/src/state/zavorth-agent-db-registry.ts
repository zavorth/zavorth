import { statSync } from "node:fs";
import path from "node:path";
import { resolveIdentityPathViaExistingAncestorSync } from "../infra/boundary-path.js";
import { executeSqliteQuerySync, getNodeSqliteKysely } from "../infra/kysely-sync.js";
import type { EngineConnection } from "../infra/sql-connection.js";
import { stageSqliteTransactionState } from "../infra/sqlite-post-commit.js";
import {
  assertAgentDeletionPathFence,
  prepareAgentDeletionPathFence,
} from "./agent-deletion-journal.js";
import {
  ZAVORTH_AGENT_SCHEMA_VERSION,
  type ZavorthAgentDatabaseRegistrationObserver,
} from "./zavorth-agent-db-contract.js";
import {
  emitZavorthAgentDatabaseRegistryChange,
  recordZavorthAgentDatabaseRegistryMutation,
} from "./zavorth-agent-db-registry-listing.js";
import {
  adoptZavorthAgentDatabaseSchema,
  invalidateZavorthAgentDatabaseValidation,
  invalidateZavorthAgentDatabaseValidationsForAgent,
  setZavorthAgentDatabaseValidation,
} from "./zavorth-agent-db-validation-cache.js";
import {
  isPersistentZavorthAgentDatabasePath,
  isSameZavorthAgentDatabasePath,
} from "./zavorth-agent-db.paths.js";
import { requireZavorthStateDatabaseIdentity } from "./zavorth-state-db-cache.js";
import type { ZavorthStateDatabase } from "./zavorth-state-db-contract.js";
import type { DB as ZavorthStateKyselyDatabase } from "./zavorth-state-db.generated.js";
import { runZavorthStateWriteTransaction } from "./zavorth-state-db.js";
import {
  resolveZavorthAgentDatabaseStoredPath,
  resolveZavorthRegisteredAgentDatabasePath,
} from "./zavorth-state-db.paths.js";

export {
  inspectZavorthRegisteredAgentDatabases,
  listZavorthRegisteredAgentDatabases,
  readZavorthAgentDatabaseRegistryToken,
} from "./zavorth-agent-db-registry-listing.js";

type ZavorthAgentRegistryDatabase = Pick<ZavorthStateKyselyDatabase, "agent_databases">;

function resolveRegisteredAgentDatabaseStoredPath(
  database: ZavorthStateDatabase,
  params: { agentId: string; path: string },
): string {
  const storedPath = resolveZavorthAgentDatabaseStoredPath(database.path, params.path);
  if (params.path !== resolveIdentityPathViaExistingAncestorSync(params.path)) {
    return storedPath;
  }
  const db = getNodeSqliteKysely<ZavorthAgentRegistryDatabase>(database.db);
  const { rows } = executeSqliteQuerySync(
    database.db,
    db.selectFrom("agent_databases").select("path").where("agent_id", "=", params.agentId),
  );
  // A canonical native open must update the existing configured locator, including external aliases.
  return rows.some((row) => row.path === storedPath)
    ? storedPath
    : (rows.find((row) =>
        isSameZavorthAgentDatabasePath(
          resolveZavorthRegisteredAgentDatabasePath(database.path, row.path),
          params.path,
        ),
      )?.path ?? storedPath);
}

export function registerZavorthAgentDatabase(
  params: {
    agentId: string;
    path: string;
    env?: NodeJS.ProcessEnv;
    schemaVersion?: number;
    /** Supplied only by the opener after integrity and canonical schema admission. */
    admittedDb?: EngineConnection;
  },
  observer?: ZavorthAgentDatabaseRegistrationObserver,
): void {
  if (!isPersistentZavorthAgentDatabasePath(params.path, params.env)) {
    if (params.admittedDb) {
      setZavorthAgentDatabaseValidation({ ...params, db: params.admittedDb });
    }
    return;
  }
  const deletionFence = prepareAgentDeletionPathFence(
    { agentId: params.agentId, path: params.path },
    { env: params.env },
  );
  let sizeBytes: number | null = null;
  try {
    sizeBytes = statSync(params.path).size;
  } catch {
    sizeBytes = null;
  }
  const lastSeenAt = Date.now();
  observer?.starting?.();
  runZavorthStateWriteTransaction(
    (database) => {
      assertAgentDeletionPathFence(database, deletionFence);
      const storedPath = resolveRegisteredAgentDatabaseStoredPath(database, params);
      const db = getNodeSqliteKysely<ZavorthAgentRegistryDatabase>(database.db);
      executeSqliteQuerySync(
        database.db,
        db
          .insertInto("agent_databases")
          .values({
            agent_id: params.agentId,
            path: storedPath,
            schema_version: params.schemaVersion ?? ZAVORTH_AGENT_SCHEMA_VERSION,
            last_seen_at: lastSeenAt,
            size_bytes: sizeBytes,
          })
          .onConflict((conflict) =>
            conflict.columns(["agent_id", "path"]).doUpdateSet({
              schema_version: params.schemaVersion ?? ZAVORTH_AGENT_SCHEMA_VERSION,
              last_seen_at: lastSeenAt,
              size_bytes: sizeBytes,
            }),
          ),
      );
      recordZavorthAgentDatabaseRegistryMutation(database, "upsert", [params]);
      const onCommitted = observer?.committed;
      if (onCommitted) {
        const receipt = Object.freeze({
          agentId: params.agentId,
          agentPath: params.path,
          stateDatabasePath: database.path,
          stateDatabaseIdentity: requireZavorthStateDatabaseIdentity(database).key,
        });
        // Record the native fact before fallible observers; the recorder never performs work.
        if (
          !stageSqliteTransactionState(database.db, {
            stage() {},
            rollback() {},
            commit: () => onCommitted(receipt),
          })
        ) {
          throw new Error(
            "Agent registration requires its canonical transaction publication scope",
          );
        }
      }
      emitZavorthAgentDatabaseRegistryChange(params.agentId, database.db);
    },
    { env: params.env, initializationAgentPaths: [params.path] },
  );
  if (params.admittedDb) {
    const database = { ...params, db: params.admittedDb };
    if (!adoptZavorthAgentDatabaseSchema(database)) {
      setZavorthAgentDatabaseValidation(database);
    }
  } else {
    invalidateZavorthAgentDatabaseValidation(params.path);
  }
}

export function unregisterZavorthAgentDatabase(params: {
  agentId: string;
  path: string;
  env?: NodeJS.ProcessEnv;
}): void {
  runZavorthStateWriteTransaction(
    (database) => {
      const storedPath = resolveRegisteredAgentDatabaseStoredPath(database, params);
      const matchingPaths = [...new Set([storedPath, params.path, path.resolve(params.path)])];
      const db = getNodeSqliteKysely<ZavorthAgentRegistryDatabase>(database.db);
      executeSqliteQuerySync(
        database.db,
        db
          .deleteFrom("agent_databases")
          .where("agent_id", "=", params.agentId)
          .where("path", "in", matchingPaths),
      );
      recordZavorthAgentDatabaseRegistryMutation(database, "remove", [params]);
      emitZavorthAgentDatabaseRegistryChange(params.agentId, database.db);
    },
    { env: params.env, initializationAgentPaths: [params.path] },
  );
  invalidateZavorthAgentDatabaseValidation(params.path);
}

/** Remove every durable database registration owned by a deleted agent. */
export function unregisterZavorthAgentDatabases(params: {
  agentId: string;
  env?: NodeJS.ProcessEnv;
  database?: ZavorthStateDatabase;
}): void {
  const options = {
    env: params.env,
    ...(params.database ? { database: params.database, path: params.database.path } : {}),
  };
  const removedPaths = runZavorthStateWriteTransaction((database) => {
    const db = getNodeSqliteKysely<ZavorthAgentRegistryDatabase>(database.db);
    const removed = executeSqliteQuerySync(
      database.db,
      db.deleteFrom("agent_databases").where("agent_id", "=", params.agentId).returning("path"),
    );
    recordZavorthAgentDatabaseRegistryMutation(
      database,
      "remove",
      removed.rows.map((row) => ({
        agentId: params.agentId,
        path: resolveZavorthRegisteredAgentDatabasePath(database.path, row.path),
      })),
    );
    emitZavorthAgentDatabaseRegistryChange(params.agentId, database.db);
    return removed.rows.map((row) =>
      resolveZavorthRegisteredAgentDatabasePath(database.path, row.path),
    );
  }, options);
  invalidateZavorthAgentDatabaseValidationsForAgent(params.agentId, removedPaths);
}
