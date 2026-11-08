import { createDeferredCore } from "../../shared/deferred.js";
import { assertAgentDatabaseAdmitted } from "../../state/agent-database-admission.js";
import { retainAgentDatabase } from "../../state/zavorth-agent-db-borrower.js";
import { isZavorthAgentDatabasePathCurrent } from "../../state/zavorth-agent-db-identity.js";
import { agentDatabaseLifecycle } from "../../state/zavorth-agent-db-lifecycle.js";
import { registerZavorthAgentDatabaseAsyncResource } from "../../state/zavorth-agent-db-resources.js";
import type { ZavorthAgentDatabase } from "../../state/zavorth-agent-db.js";
import { getZavorthDatabaseMaintenanceScope } from "../../state/zavorth-state-db-async-lifecycle.js";
import {
  captureZavorthStateDatabaseReadAdmission,
  registerZavorthStateDatabaseAsyncResource,
} from "../../state/zavorth-state-db-cache.js";
import { resolveZavorthStateSqlitePath } from "../../state/zavorth-state-db.paths.js";
import type { SessionEntryCommitContext } from "./session-accessor.types.js";

/** Native-only scopes retain their original handle, not a pathname reopened after commit. */
export async function withNativeSessionCommitContext<T>(
  database: ZavorthAgentDatabase,
  env: NodeJS.ProcessEnv,
  commit: (source?: SessionEntryCommitContext) => T,
  afterCommitted?: (context: SessionEntryCommitContext) => Promise<void>,
): Promise<T> {
  if (!afterCommitted) {
    return commit();
  }
  if (database.db.isTransaction) {
    throw new Error("Session commit follow-up requires an outer transaction");
  }
  const capturedEnv = Object.freeze({ ...env });
  const state = captureZavorthStateDatabaseReadAdmission(
    resolveZavorthStateSqlitePath(capturedEnv),
  );
  const maintenance = getZavorthDatabaseMaintenanceScope();
  const completion = createDeferredCore();
  let active = true;
  const revoke = () => {
    active = false;
  };
  const context: SessionEntryCommitContext = {
    env: capturedEnv,
    assertCurrent() {
      if (
        !active ||
        agentDatabaseLifecycle.databases.get(database.path) !== database ||
        !isZavorthAgentDatabasePathCurrent(database)
      ) {
        throw new Error("Session commit owner is no longer current");
      }
      if (agentDatabaseLifecycle.failures.has(database.path)) {
        throw agentDatabaseLifecycle.failures.get(database.path);
      }
      state.assertCurrent();
      maintenance?.assertAdmission();
      assertAgentDatabaseAdmitted(database.agentId, { env: capturedEnv });
    },
  };
  context.assertCurrent();
  const release = retainAgentDatabase(database.db);
  let unregisterAgent: (() => void) | undefined;
  let unregisterState: (() => void) | undefined;
  try {
    unregisterAgent = registerZavorthAgentDatabaseAsyncResource({
      agentId: database.agentId,
      path: database.path,
      revoke,
      close: () => completion.promise,
    });
    unregisterState = registerZavorthStateDatabaseAsyncResource({
      admission: state,
      close: async () => {
        revoke();
        await completion.promise;
      },
    });
    const result = commit(context);
    await afterCommitted(context);
    return result;
  } finally {
    revoke();
    release();
    completion.resolve();
    unregisterAgent?.();
    unregisterState?.();
  }
}
