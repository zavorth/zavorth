import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { isPostgresSqlConnection } from "../infra/sql-connection.js";
import { withZavorthTestState } from "../test-utils/zavorth-test-state.js";
import type {
  ZavorthAgentDatabase,
  ZavorthAgentDatabaseOptions,
} from "./zavorth-agent-db-contract.js";
import {
  getZavorthAgentDatabaseValidation,
  invalidateZavorthAgentDatabaseValidation,
} from "./zavorth-agent-db-validation-cache.js";
import {
  closeZavorthAgentDatabaseByPath,
  openZavorthAgentDatabase,
} from "./zavorth-agent-db.js";

type NativeAgentDatabase = ZavorthAgentDatabase & { db: DatabaseSync };

function assertNativeAgentDatabase(
  database: ZavorthAgentDatabase,
): asserts database is NativeAgentDatabase {
  if (isPostgresSqlConnection(database.db)) {
    throw new Error("Native validation fixture requires SQLite");
  }
}

export async function withReceiptFixture(
  populated: boolean,
  run: (
    database: NativeAgentDatabase,
    options: ZavorthAgentDatabaseOptions,
  ) => void | Promise<void>,
) {
  await withZavorthTestState({ scenario: "minimal" }, async ({ env }) => {
    const options = { agentId: "main", env };
    let database = openZavorthAgentDatabase(options);
    assertNativeAgentDatabase(database);
    if (populated) {
      database.db.exec(`INSERT INTO session_nodes
        (session_key, current_session_id, entry_json, updated_at)
        VALUES ('agent:main:existing', 'existing', '{"sessionId":"existing","updatedAt":1}', 1);
        UPDATE session_nodes SET entry_valid = 1;
        DELETE FROM session_canonical_validation_pending;`);
      invalidateZavorthAgentDatabaseValidation(database.path);
      closeZavorthAgentDatabaseByPath(database.path);
      database = openZavorthAgentDatabase(options);
      assertNativeAgentDatabase(database);
    }
    await run(database, options);
  });
}

export function independentWorkerReceipt(database: ZavorthAgentDatabase) {
  const receipt = getZavorthAgentDatabaseValidation(database);
  if (!receipt) {
    throw new Error("Expected physical validation receipt");
  }
  // A native first opener can establish proof before the host has any receipt.
  return {
    ...receipt,
    receiptId: randomUUID(),
    valid: receipt.valid.slice(0),
    canonicalReady: receipt.canonicalReady.slice(0),
  };
}
