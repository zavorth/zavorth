import type { DatabaseSync } from "node:sqlite";
import { isPromiseLike } from "@zavorth/normalization-core/promise-like";
import { cloneEnvWithPlatformSemantics } from "../config/config-env-vars.js";
import { resolveStateDir } from "../config/state-dir.js";
import { assertExistingDatabaseIdentity } from "../infra/sqlite-worker-identity.js";
import { waitForAgentDatabaseWriteAdmission } from "./agent-database-preparation-context.js";
import { retainAgentDatabase } from "./zavorth-agent-db-borrower.js";
import type {
  ZavorthAgentDatabase,
  ZavorthAgentDatabaseOptions,
} from "./zavorth-agent-db-contract.js";
import { readZavorthAgentDatabaseIdentity } from "./zavorth-agent-db-identity.js";
import {
  getZavorthAgentDatabaseIfOpen,
  withZavorthAgentDatabaseRuntime,
} from "./zavorth-agent-db.js";
import { resolveZavorthAgentSqlitePath } from "./zavorth-agent-db.paths.js";
import { runZavorthAgentWriteAdmission } from "./zavorth-agent-write-admission.js";

/** Admit a synchronous mutation without blocking a reclamation worker's parent callback. */
export async function withZavorthAgentDatabaseWrite<T>(
  inputOptions: ZavorthAgentDatabaseOptions,
  operation: (database: ZavorthAgentDatabase) => T,
  expectedDatabase?: DatabaseSync,
  signal?: AbortSignal,
): Promise<T> {
  const options = {
    ...inputOptions,
    env: cloneEnvWithPlatformSemantics(inputOptions.env ?? process.env),
  };
  // Relative paths and legacy-root discovery must not retarget a queued operation.
  options.env.ZAVORTH_STATE_DIR = resolveStateDir(options.env);
  const pathname = resolveZavorthAgentSqlitePath(options);
  options.path = pathname;
  const preparation = waitForAgentDatabaseWriteAdmission(options.agentId, {
    env: options.env,
    signal,
  });
  if (preparation) {
    await preparation;
  }
  const run = async (database: ZavorthAgentDatabase): Promise<T> => {
    const { identity, birthtime } = readZavorthAgentDatabaseIdentity(database);
    assertExistingDatabaseIdentity(pathname, `file:${identity}`, birthtime);
    const result = operation(database);
    if (isPromiseLike(result)) {
      // A malformed callback must not leave an admitted tail writing after the
      // queue is released, even though asynchronous mutations are unsupported.
      await result;
      throw new Error("Agent database write callbacks must remain synchronous");
    }
    return result;
  };
  return runZavorthAgentWriteAdmission(
    options,
    async (_identity, assertCurrent) => {
      if (!expectedDatabase) {
        return await withZavorthAgentDatabaseRuntime(options, run, assertCurrent);
      }
      const database = getZavorthAgentDatabaseIfOpen(options);
      if (!database || database.db !== expectedDatabase || !expectedDatabase.isOpen) {
        throw new Error("Borrowed agent database closed or changed before write admission");
      }
      const release = retainAgentDatabase(expectedDatabase);
      try {
        // Handle identity is not permission: the caller checks its live manager
        // and run authority in operation, after this wait and before mutation.
        return await run(database);
      } finally {
        release();
      }
    },
    true,
    undefined,
    signal,
  );
}
