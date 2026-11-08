import { registerNodeSqliteDisposeCallback } from "../infra/kysely-sync-cache-state.js";
import { sqlPublicationAnchor, type EngineConnection } from "../infra/sql-connection.js";
import { runSqliteReadOperationSync } from "../infra/sqlite-schema-facts.js";
import { normalizeAgentId } from "../routing/session-key.js";
import { resolveGlobalSingleton } from "../shared/global-singleton.js";
import { isArtifactPreservingStateRead } from "./artifact-preserving-state-reads.js";
import {
  getZavorthAgentDatabaseIfOpen,
  retainAgentDatabase,
} from "./zavorth-agent-db-borrower.js";
import type {
  ZavorthAgentDatabase,
  ZavorthAgentDatabaseOptions,
} from "./zavorth-agent-db-contract.js";
import {
  createZavorthAgentDatabaseClaim,
  type ZavorthAgentDatabaseClaim,
} from "./zavorth-agent-db-identity.js";
import {
  openZavorthAgentDatabaseReadOnly,
  readZavorthAgentDatabase,
  readZavorthAgentDatabaseSnapshot,
  withFreshZavorthAgentDatabaseReadOnly,
  type ZavorthAgentDatabaseReadOnlyResult,
  type ZavorthAgentReadOnlyDatabase,
} from "./zavorth-agent-db-readonly-open.js";
import {
  retainCachedZavorthAgentDatabaseReadOnly,
  withScopedZavorthAgentDatabaseReadOnly,
  type ZavorthAgentDatabaseReadOnlyBehavior,
  ZavorthAgentDatabaseReadOnlyScope,
} from "./zavorth-agent-db-readonly-scope.js";
import {
  isIncognitoZavorthAgentSqlitePath,
  resolveZavorthAgentSqlitePath,
} from "./zavorth-agent-db.paths.js";

const companions = resolveGlobalSingleton(
  Symbol.for("zavorth.agentDatabaseReadOnlyCompanions"),
  () => new WeakMap<EngineConnection, ZavorthAgentDatabaseReadOnlyScope>(),
);

export {
  openZavorthAgentDatabaseReadOnly,
  type ZavorthAgentReadOnlyDatabase,
} from "./zavorth-agent-db-readonly-open.js";

/**
 * Look up a process-held handle without adopting writer-side failures.
 *
 * Read-only reads are meant to survive a latched open failure or an ownership
 * mismatch that only the writable lifecycle cares about; those callers fall
 * back to a fresh connection, which reports the precise reason.
 */
function findOpenAgentDatabase(
  options: ZavorthAgentDatabaseOptions,
): ZavorthAgentDatabase | undefined {
  try {
    return getZavorthAgentDatabaseIfOpen(options);
  } catch {
    return undefined;
  }
}

/** Retain an existing store across awaits without materializing a writable database. */
export function retainZavorthAgentDatabaseReadOnly(
  options: ZavorthAgentDatabaseOptions,
):
  | { found: true; database: ZavorthAgentReadOnlyDatabase; claim: ZavorthAgentDatabaseClaim }
  | { found: false; reason: "database-missing" | "schema-missing" } {
  if (isArtifactPreservingStateRead("agent", resolveZavorthAgentSqlitePath(options))) {
    const inspected = openZavorthAgentDatabaseReadOnly(options);
    return inspected.found
      ? {
          found: true,
          database: inspected.database,
          claim: createZavorthAgentDatabaseClaim(inspected.database, inspected.database.close),
        }
      : inspected;
  }
  const opened = findOpenAgentDatabase(options);
  if (opened && !opened.db.isTransaction) {
    return {
      found: true,
      database: opened,
      claim: createZavorthAgentDatabaseClaim(opened, retainAgentDatabase(opened.db)),
    };
  }
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveZavorthAgentSqlitePath({ ...options, agentId });
  return retainCachedZavorthAgentDatabaseReadOnly({ ...options, agentId, path: pathname });
}

/** Read agent state without creating, registering, migrating, or joining its writable lifecycle. */
export function withZavorthAgentDatabaseReadOnly<T>(
  operation: (database: ZavorthAgentReadOnlyDatabase) => T,
  options: ZavorthAgentDatabaseOptions,
  behavior: ZavorthAgentDatabaseReadOnlyBehavior = {},
): ZavorthAgentDatabaseReadOnlyResult<T> {
  const agentId = normalizeAgentId(options.agentId);
  const pathname = resolveZavorthAgentSqlitePath({ ...options, agentId });
  if (isArtifactPreservingStateRead("agent", pathname)) {
    return withFreshZavorthAgentDatabaseReadOnly(operation, options, behavior);
  }
  if (isIncognitoZavorthAgentSqlitePath(pathname, { agentId, env: options.env })) {
    return { found: false, reason: "database-missing" };
  }
  // Borrow only outside a transaction so readers see committed rows.
  // The writer owns reused handles; this call closes only fresh connections.
  const processOpened = behavior.allowExtension
    ? undefined
    : findOpenAgentDatabase({ ...options, agentId });
  if (processOpened?.db.isTransaction) {
    /** Keep committed reads separate from the writer using the ordinary reader lifecycle. */
    const companionOptions = { ...options, agentId };
    let scope = companions.get(processOpened.db);
    if (!scope) {
      scope = new ZavorthAgentDatabaseReadOnlyScope(true);
      const owned = scope;
      registerNodeSqliteDisposeCallback(sqlPublicationAnchor(processOpened.db), () =>
        owned.close(),
      );
      companions.set(processOpened.db, scope);
    }
    const owned = scope;
    return owned.run({ agentId: processOpened.agentId, path: processOpened.path }, () =>
      owned.read(operation, companionOptions, behavior),
    );
  }
  if (!processOpened) {
    return withScopedZavorthAgentDatabaseReadOnly(
      operation,
      { ...options, agentId, path: pathname },
      behavior,
    );
  }
  if (behavior.snapshot) {
    return readZavorthAgentDatabaseSnapshot(processOpened, operation);
  }
  // The migration owner publishes changes to the handle's shared schema admission.
  return runSqliteReadOperationSync(processOpened.db, () =>
    readZavorthAgentDatabase(processOpened, operation),
  );
}
