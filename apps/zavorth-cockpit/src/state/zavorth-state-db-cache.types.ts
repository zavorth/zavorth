import type { EngineConnection } from "../infra/sql-connection.js";
import type { createSqliteTerminalOpenLatch } from "../infra/sqlite-terminal-open-latch.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import type { createZavorthStateDatabaseAsyncLifecycle } from "./zavorth-state-db-async-lifecycle.js";
import type { StateDatabaseBorrowers } from "./zavorth-state-db-borrow.js";
import type {
  ZavorthStateDatabase,
  ZavorthStateDatabaseLifecycleEvent,
  StateDatabaseHandle,
} from "./zavorth-state-db-contract.js";

export type StateDatabaseLifecycle = {
  cachedDatabases: Map<string, ZavorthStateDatabase>;
  retainedDatabaseHandles: Map<EngineConnection, StateDatabaseHandle>;
  idleTimers: WeakMap<EngineConnection, ReturnType<typeof setTimeout>>;
  idleReferences: WeakMap<EngineConnection, Set<object>>;
  unregisterRetainedExitClose?: () => void;
  databaseIdentities: WeakMap<EngineConnection, DatabasePathIdentity>;
  borrowers: WeakMap<EngineConnection, StateDatabaseBorrowers>;
  databaseLifecycleListeners: Set<(event: ZavorthStateDatabaseLifecycleEvent) => void>;
  terminalOpenLatch: ReturnType<typeof createSqliteTerminalOpenLatch>;
  asyncResources: ReturnType<typeof createZavorthStateDatabaseAsyncLifecycle>;
};
