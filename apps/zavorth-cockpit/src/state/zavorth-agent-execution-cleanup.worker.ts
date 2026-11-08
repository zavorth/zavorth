import type { SqliteWorkerCommand } from "../infra/sqlite-worker-contract.js";
import { requestSqliteWorkerOperationAdmission } from "../infra/sqlite-worker-operation-admission.js";
import { releaseExitedZavorthAgentDatabaseLeaseInDatabase } from "./zavorth-agent-db-lease.js";
import { requireZavorthStateDatabaseIdentity } from "./zavorth-state-db-cache.js";
import type { ZavorthStateDatabase } from "./zavorth-state-db-contract.js";
import { runZavorthStateWriteTransaction } from "./zavorth-state-db.js";
import type { ZavorthStateWorkerCleanupOperations } from "./zavorth-state-worker-contract.js";

export function executeAgentDatabaseCleanupCommand(
  command: SqliteWorkerCommand<
    Pick<ZavorthStateWorkerCleanupOperations, "agentDatabases.releaseExitedLease">
  >,
  database: ZavorthStateDatabase,
  env: NodeJS.ProcessEnv,
): void {
  runZavorthStateWriteTransaction(
    (current) => {
      if (
        current.path !== command.input.sharedStatePath ||
        requireZavorthStateDatabaseIdentity(current).key !== command.input.sharedStateIdentity
      ) {
        throw new Error("Retired agent cleanup cannot adopt a replacement shared database");
      }
      releaseExitedZavorthAgentDatabaseLeaseInDatabase(
        current.db,
        command.input,
        command.input.outcome,
        () =>
          requestSqliteWorkerOperationAdmission({
            stage: "prepare",
            facts: "agent-integrity-invalidated",
          }),
      );
    },
    { database, path: database.path, env },
  );
}
