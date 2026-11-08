import {
  assertStateDatabaseAccessAllowed,
  assertStateDatabaseReadAllowed,
} from "../infra/gateway-state-owner.js";
import { registerNodeSqliteKyselyQueryErrorHandler } from "../infra/kysely-sync-cache-state.js";
import { registerProcessExitCleanup } from "../infra/process-exit-cleanup.js";
import { isPostgresSqlConnection, type EngineConnection } from "../infra/sql-connection.js";
import { isSqliteCorruptionError } from "../infra/sqlite-error-diagnostics.js";
import { throwSqliteLifecycleErrors } from "../infra/sqlite-lifecycle-errors.js";
import { createSqliteTerminalOpenLatch } from "../infra/sqlite-terminal-open-latch.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import { readGlobalSingleton, resolveGlobalSingleton } from "../shared/global-singleton.js";
import { ZavorthQuarantineReadCleanupError } from "./zavorth-quarantine-error.js";
import { readZavorthDatabaseQuarantineFailure } from "./zavorth-quarantine-store.js";
import {
  createZavorthStateDatabaseAsyncLifecycle,
  getZavorthDatabaseMaintenanceScope,
  isZavorthDatabaseMaintenanceResourceOwned,
  observeZavorthDatabaseMaintenanceResource,
  type ZavorthStateDatabaseReadAdmission,
} from "./zavorth-state-db-async-lifecycle.js";
import {
  assertStateDatabaseBorrowersReleased,
  createStateDatabaseRetainer,
  type StateDatabaseBorrowers,
} from "./zavorth-state-db-borrow.js";
import { createStateDatabaseCacheAdmission } from "./zavorth-state-db-cache.admission.js";
import { createStateDatabaseIdleRetirement } from "./zavorth-state-db-cache.idle.js";
import type { StateDatabaseLifecycle } from "./zavorth-state-db-cache.types.js";
import { createStateDatabaseWalOwner } from "./zavorth-state-db-cache.wal.js";
import type {
  ZavorthStateDatabase,
  ZavorthStateDatabaseCloseOptions,
  ZavorthStateDatabaseLifecycleEvent,
  StateDatabaseHandle,
} from "./zavorth-state-db-contract.js";
import {
  closeStateDatabaseHandle,
  readTrackedStateDatabaseIdentity,
} from "./zavorth-state-db-handle.js";
import { invalidateZavorthStateRuntimeIntegrity } from "./zavorth-state-db-integrity-admission.js";
import { retainSqliteDatabaseRemovalExclusion } from "./zavorth-state-db-removal-exclusion.js";
import { assertExistingZavorthStateSchemaCacheAdmission } from "./zavorth-state-db-schema-policy.js";
import { openClawStateSnapshotOwners } from "./zavorth-state-db-snapshot-owner.js";
import { resolveDatabasePath } from "./zavorth-state-db.paths.js";
import type { ZavorthStateWorkerContext } from "./zavorth-state-worker-context.types.js";

const STATE_DATABASE_LIFECYCLE_KEY = Symbol.for("zavorth.stateDatabaseLifecycle");
const stateDatabaseLifecycle = resolveGlobalSingleton<StateDatabaseLifecycle>(
  STATE_DATABASE_LIFECYCLE_KEY,
  () => ({
    cachedDatabases: new Map<string, ZavorthStateDatabase>(),
    retainedDatabaseHandles: new Map<EngineConnection, StateDatabaseHandle>(),
    idleTimers: new WeakMap(),
    idleReferences: new WeakMap(),
    unregisterRetainedExitClose: undefined,
    databaseIdentities: new WeakMap<EngineConnection, DatabasePathIdentity>(),
    borrowers: new WeakMap<EngineConnection, StateDatabaseBorrowers>(),
    databaseLifecycleListeners: new Set<(event: ZavorthStateDatabaseLifecycleEvent) => void>(),
    terminalOpenLatch: createSqliteTerminalOpenLatch({
      closeByPath: (pathname, error) => cacheAdmission.closeTerminalFailure(pathname, error),
    }),
    asyncResources: createZavorthStateDatabaseAsyncLifecycle(),
  }),
  () => closeZavorthStateDatabaseAsync(),
  "shared-state",
);
const {
  cachedDatabases,
  retainedDatabaseHandles,
  idleTimers,
  idleReferences,
  databaseIdentities,
  borrowers,
  databaseLifecycleListeners,
  terminalOpenLatch,
  asyncResources,
} = stateDatabaseLifecycle;

const { touch: touchStateDatabase, retain: retainZavorthStateDatabaseForIdle } =
  createStateDatabaseIdleRetirement(stateDatabaseLifecycle, retireZavorthStateDatabaseHandle);
const {
  register: registerStateDatabaseWalAdmission,
  readHealth: readZavorthStateWalHealth,
  ownRetirement: ownStateDatabaseRetirement,
  stop: stopZavorthStateDatabaseMaintenance,
} = createStateDatabaseWalOwner(
  stateDatabaseLifecycle,
  retainZavorthStateDatabaseForIdle,
  requireZavorthStateDatabaseIdentity,
);
export { readZavorthStateWalHealth, retainZavorthStateDatabaseForIdle };

function notifyZavorthStateDatabaseLifecycle(event: ZavorthStateDatabaseLifecycleEvent): void {
  const notification =
    event.kind === "open-error"
      ? { ...event, identity: event.identity ?? asyncResources.knownIdentity(event.path) }
      : event;
  for (const listener of databaseLifecycleListeners) {
    listener(notification);
  }
}

function notifyZavorthStateDatabaseClosed(database: StateDatabaseHandle): void {
  notifyZavorthStateDatabaseLifecycle({
    kind: "closed",
    path: database.path,
    identity: requireZavorthStateDatabaseIdentity(database),
  });
}

export function requireZavorthStateDatabaseIdentity(
  database: Pick<StateDatabaseHandle, "db">,
): DatabasePathIdentity {
  const identity = databaseIdentities.get(database.db);
  if (!identity) {
    throw new Error("Published shared-state owner has no recorded database identity");
  }
  return identity;
}

const cacheAdmission = createStateDatabaseCacheAdmission({
  cachedDatabases,
  evict: evictCachedZavorthStateDatabase,
  invalidate: (pathname) => asyncResources.invalidate(pathname),
  notifyTerminalFailure: (pathname, error) =>
    notifyZavorthStateDatabaseLifecycle({
      kind: "terminal-failure",
      path: pathname,
      error,
      identity: asyncResources.knownIdentity(pathname),
    }),
});

export function registerZavorthStateDatabaseLifecycleListener(
  listener: (event: ZavorthStateDatabaseLifecycleEvent) => void,
): () => void {
  databaseLifecycleListeners.add(listener);
  for (const database of cachedDatabases.values()) {
    if (database.db.isOpen) {
      listener({
        kind: "opened",
        database,
        identity: requireZavorthStateDatabaseIdentity(database),
      });
    }
  }
  return () => databaseLifecycleListeners.delete(listener);
}

/** Invalidate path-scoped projections on non-open database lifecycle events. */
export function registerZavorthStatePathCacheInvalidation<Key, Value extends { path: string }>(
  cache: Map<Key, Value>,
): () => void {
  return registerZavorthStateDatabaseLifecycleListener((event) => {
    if (event.kind !== "opened") {
      for (const [key, value] of cache) {
        if (value.path === (event.identity?.canonicalPath ?? event.path)) {
          cache.delete(key);
        }
      }
    }
  });
}

function retainStateDatabaseClose(database: StateDatabaseHandle): void {
  retainedDatabaseHandles.set(database.db, database);
  stateDatabaseLifecycle.unregisterRetainedExitClose ??= registerProcessExitCleanup(
    closeZavorthStateDatabase,
  );
}

function ownMaintenanceStateDatabaseHandle(database: StateDatabaseHandle): void {
  getZavorthDatabaseMaintenanceScope()?.own(database.db, "shared-handles", async () => {
    const closingScope = getZavorthDatabaseMaintenanceScope();
    if (!closingScope || !isZavorthDatabaseMaintenanceResourceOwned(database.db, closingScope)) {
      return;
    }
    if (
      cachedDatabases.get(database.path) === database ||
      retainedDatabaseHandles.get(database.db) === database
    ) {
      await database.walMaintenance?.stop();
      if (
        isZavorthDatabaseMaintenanceResourceOwned(database.db, closingScope) &&
        (cachedDatabases.get(database.path) === database ||
          retainedDatabaseHandles.get(database.db) === database)
      ) {
        retireZavorthStateDatabaseHandle(database, false);
      }
    }
  });
}

function closeUnpublishedZavorthStateDatabaseHandle(database: StateDatabaseHandle): unknown[] {
  const errors = closeZavorthStateDatabaseHandle(database);
  if (retainedDatabaseHandles.get(database.db) === database) {
    ownMaintenanceStateDatabaseHandle(database);
  }
  return errors;
}

/** Retain one exact canonical native owner; only the final reference retires its handle. */
export const {
  retain: retainZavorthStateDatabase,
  borrowForRead: borrowZavorthStateDatabaseForAsyncRead,
  retainForIndependentRead: retainZavorthStateDatabaseForIndependentRead,
} = createStateDatabaseRetainer(stateDatabaseLifecycle, {
  assertOpen(pathname, ownership) {
    assertZavorthStateDatabaseOpenAllowed(pathname, ownership);
    assertExistingZavorthStateSchemaCacheAdmission(pathname, stateDatabaseLifecycle);
  },
  capture: (pathname) => asyncResources.capture(pathname),
  retire: retireZavorthStateDatabaseHandle,
  retainFailed: retainStateDatabaseClose,
  ownRetirement: ownStateDatabaseRetirement,
  touch: touchStateDatabase,
});

/** Close both physical-handle owners while retaining every cleanup failure. */
function closeZavorthStateDatabaseHandle(
  database: StateDatabaseHandle,
  options?: Parameters<ZavorthStateDatabase["walMaintenance"]["close"]>[0],
): unknown[] {
  clearTimeout(idleTimers.get(database.db));
  idleTimers.delete(database.db);
  try {
    assertStateDatabaseBorrowersReleased(borrowers.get(database.db), database.path);
  } catch (error) {
    const owner = borrowers.get(database.db);
    if (owner) {
      owner.retiring = true;
      // Deferred native cleanup keeps this exact request, not the last read pin's scope.
      owner.retirement = {
        ordinary: true,
        isCurrent: () => true,
        retire: () => {
          throwSqliteLifecycleErrors(
            closeZavorthStateDatabaseHandle(database, options),
            `Zavorth state database cleanup failed for ${database.path}.`,
          );
          owner.cleanupComplete = true;
          borrowers.delete(database.db);
        },
      };
    }
    retainStateDatabaseClose(database);
    return [error];
  }
  idleReferences.delete(database.db);
  openClawStateSnapshotOwners.release(database.db);
  const { errors, cleanupPending } = closeStateDatabaseHandle(database, options);
  if (database.db.isOpen || cleanupPending) {
    retainStateDatabaseClose(database);
  } else {
    retainedDatabaseHandles.delete(database.db);
  }
  // A failed native close retains physical custody, never a successful cache hit.
  if (cachedDatabases.get(database.path)?.db === database.db) {
    cachedDatabases.delete(database.path);
  }
  if (retainedDatabaseHandles.size === 0) {
    stateDatabaseLifecycle.unregisterRetainedExitClose?.();
    stateDatabaseLifecycle.unregisterRetainedExitClose = undefined;
  }
  return errors;
}

function evictCachedZavorthStateDatabase(database: ZavorthStateDatabase): boolean {
  if (!isPostgresSqlConnection(database.db)) {
    invalidateZavorthStateRuntimeIntegrity(database.db);
  }
  if (cachedDatabases.get(database.path) !== database) {
    return false;
  }
  // Remove ownership before cleanup. A poisoned native handle can reject close,
  // but it must never remain discoverable as the process-wide shared handle.
  asyncResources.invalidate(database.path);
  cachedDatabases.delete(database.path);
  notifyZavorthStateDatabaseClosed(database);
  // A poisoned cache owner is not the database lifecycle owner. PASSIVE avoids
  // waiting on readers or resetting recovery frames another connection needs.
  closeZavorthStateDatabaseHandle(database, { checkpointMode: "PASSIVE" });
  return true;
}

/** Evict an exact cached shared-state owner after a proven corruption read. */
function evictZavorthStateDatabaseAfterCorruption(
  database: ZavorthStateDatabase,
  error: unknown,
): boolean {
  return isSqliteCorruptionError(error) && evictCachedZavorthStateDatabase(database);
}

/** Publish a fully opened handle and bind query corruption to its exact cache owner. */
function publishZavorthStateDatabase(
  database: ZavorthStateDatabase,
  env: NodeJS.ProcessEnv,
): ZavorthStateDatabase {
  const { db, path: pathname } = database;
  const { identity, admission } = asyncResources.publish(pathname);
  // Lifecycle settlement retains this projection after native disposal clears its identity.
  databaseIdentities.set(db, readTrackedStateDatabaseIdentity(db) ?? identity);
  cachedDatabases.set(pathname, database);
  registerStateDatabaseWalAdmission(database, identity, admission, env);
  touchStateDatabase(database);
  openClawStateSnapshotOwners.register(database, () => cachedDatabases.get(pathname));
  ownMaintenanceStateDatabaseHandle(database);
  notifyZavorthStateDatabaseLifecycle({ kind: "opened", database, identity });
  if (!isPostgresSqlConnection(db)) {
    registerNodeSqliteKyselyQueryErrorHandler(db, (error) => {
      // Write transactions own rollback and evict at their outer boundary.
      if (!db.isTransaction && isSqliteCorruptionError(error)) {
        evictCachedZavorthStateDatabase(database);
      }
    });
  }
  terminalOpenLatch.clear(pathname);
  return database;
}

/** Looking up an admitted handle does not consume schema or row facts. */
function getCachedZavorthStateDatabase(
  pathname: string,
  options?: { readOnly: true },
): ZavorthStateDatabase | undefined {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  const runtimeFailure = terminalOpenLatch.get(resolvedPath);
  if (runtimeFailure) {
    throw runtimeFailure;
  }
  const database = readCachedZavorthStateDatabase(resolvedPath, options?.readOnly === true);
  if (database) {
    touchStateDatabase(database);
  }
  return database;
}

function readCachedZavorthStateDatabase(
  resolvedPath: string,
  readOnly: boolean,
): ZavorthStateDatabase | undefined {
  const maintenance = getZavorthDatabaseMaintenanceScope();
  if (readOnly) {
    maintenance?.assertReadAdmission();
  } else {
    maintenance?.assertAdmission();
  }
  assertExistingZavorthStateSchemaCacheAdmission(resolvedPath, stateDatabaseLifecycle);
  const database = cachedDatabases.get(resolvedPath);
  if (database && borrowers.get(database.db)?.retiring) {
    throw new Error(`Zavorth state database native borrower cleanup is pending: ${resolvedPath}`);
  }
  return database;
}

/** Fact checks retain admission, not idle handles; native transactions expose staged facts. */
export function prepareZavorthStateCachedRead(pathname: string) {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  getCachedZavorthStateDatabase(resolvedPath, { readOnly: true });
  // Terminal failures invalidate this admission before closing the native owner.
  const admission = asyncResources.capture(resolvedPath);
  return () => {
    admission.assertCurrent();
    return readCachedZavorthStateDatabase(resolvedPath, true);
  };
}

/** Keep the admitted revision live while a synchronous reader consumes its row facts. */
function withCachedZavorthStateDatabase<T>(
  pathname: string,
  options: { readOnly: true } | undefined,
  operation: (database: ZavorthStateDatabase) => T,
): T | undefined {
  const database = getCachedZavorthStateDatabase(pathname, options);
  return database && cacheAdmission.read(database, operation);
}

function getZavorthStateDatabaseIfOpenAtPath(pathname: string): ZavorthStateDatabase | undefined {
  const cached = getCachedZavorthStateDatabase(pathname);
  observeZavorthDatabaseMaintenanceResource(cached?.db.isOpen ? cached.db : undefined);
  return cached?.db.isOpen ? cached : undefined;
}

/** Remove a closed cached owner while fresh-open access is held. */
function closeStaleCachedZavorthStateDatabase(database: ZavorthStateDatabase): void {
  if (cachedDatabases.get(database.path) !== database) {
    return;
  }
  asyncResources.invalidate(database.path);
  const errors = closeZavorthStateDatabaseHandle(database);
  notifyZavorthStateDatabaseClosed(database);
  throwSqliteLifecycleErrors(
    errors,
    `Stale Zavorth state database cleanup failed for ${database.path}.`,
  );
}

/** Latch integrity refusals so later opens fail without rescanning. */
export function recordZavorthStateDatabaseOpenFailure(pathname: string, error: Error): void {
  terminalOpenLatch.record(resolveDatabasePath({ path: pathname }), error);
}

/** Clear a terminal open failure after doctor rewrites the database file. */
export function clearZavorthStateDatabaseOpenFailure(pathname: string): void {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  terminalOpenLatch.clear(resolvedPath);
  asyncResources.invalidate(resolvedPath);
  notifyZavorthStateDatabaseLifecycle({
    kind: "failure-cleared",
    path: resolvedPath,
    identity: asyncResources.knownIdentity(resolvedPath),
  });
}

/** Validate the canonical terminal fact before acquiring a domain-operation lease. */
export async function getZavorthStateDatabaseTerminalFailureAsync(
  context: ZavorthStateWorkerContext,
  signal?: AbortSignal,
): Promise<Error | undefined> {
  context.admission.assertCurrent();
  signal?.throwIfAborted();
  return terminalOpenLatch.get(context.admission.databasePath);
}

/** Reject shared-state access after a process-local terminal failure. */
function assertZavorthStateDatabaseOpenAllowed(pathname: string, ownership?: "cached-read"): void {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  const assertAllowed =
    ownership === "cached-read" ? assertStateDatabaseReadAllowed : assertStateDatabaseAccessAllowed;
  assertAllowed(pathname);
  const { identity } = asyncResources.capture(resolvedPath);
  const terminalFailure = terminalOpenLatch.get(resolvedPath);
  if (terminalFailure) {
    throw terminalFailure;
  }
  for (const database of retainedDatabaseHandles.values()) {
    if (
      borrowers.get(database.db)?.retiring &&
      (database.path === resolvedPath || databaseIdentities.get(database.db)?.key === identity.key)
    ) {
      throw new Error(`Zavorth state database native borrower cleanup is pending: ${pathname}`);
    }
  }
}

function recordZavorthStateDatabaseLifecycleOpenError(pathname: string, error: unknown): void {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  notifyZavorthStateDatabaseLifecycle({ kind: "open-error", path: resolvedPath, error });
}

function assertZavorthStateDatabaseFreshOpenAllowedAtPath(
  pathname: string,
  env: NodeJS.ProcessEnv,
  onNativeCleanupFailure?: (error: ZavorthQuarantineReadCleanupError) => void,
  refreshQuarantineIdentity?: true,
): void {
  assertZavorthStateDatabaseOpenAllowed(pathname);
  let quarantineFailure: Error | undefined;
  try {
    const options = { env, refreshIdentity: refreshQuarantineIdentity };
    quarantineFailure = readZavorthDatabaseQuarantineFailure("state", pathname, options);
  } catch (error) {
    if (!(error instanceof ZavorthQuarantineReadCleanupError)) {
      throw error;
    }
    onNativeCleanupFailure?.(error);
  }
  if (quarantineFailure?.cause instanceof ZavorthQuarantineReadCleanupError) {
    onNativeCleanupFailure?.(quarantineFailure.cause);
  }
  if (quarantineFailure) {
    // Revoke owners without a process-local latch that could outlive the durable decision.
    cacheAdmission.closeTerminalFailure(pathname, quarantineFailure);
    throw quarantineFailure;
  }
}

/** SQLite owns checkpoint exclusion; retirement joins the actual native handle. */
function retireZavorthStateDatabaseHandle(
  database: StateDatabaseHandle,
  retireAdmission = true,
  options?: ZavorthStateDatabaseCloseOptions,
): void {
  // Retained native custody permits disposal after the caller loses admission.
  assertStateDatabaseBorrowersReleased(borrowers.get(database.db), database.path);
  const borrowedOwner = borrowers.get(database.db);
  try {
    const wasCached = cachedDatabases.get(database.path)?.db === database.db;
    if (retireAdmission) {
      asyncResources.invalidate(database.path);
    }
    const errors = closeZavorthStateDatabaseHandle(database, options);
    if (wasCached && retireAdmission) {
      try {
        notifyZavorthStateDatabaseClosed(database);
      } catch (error) {
        errors.push(error);
      }
    }
    throwSqliteLifecycleErrors(
      errors,
      `Zavorth state database cleanup failed for ${database.path}.`,
    );
  } catch (error) {
    if (borrowedOwner) {
      retainStateDatabaseClose(database);
    }
    throw error;
  }
  if (borrowedOwner) {
    borrowedOwner.cleanupComplete = true;
    borrowers.delete(database.db);
  }
}

/** Close cached and disposal-only handles, preserving independent cleanup failures. */
function retireZavorthStateDatabaseHandles(
  pathname?: string,
  options?: ZavorthStateDatabaseCloseOptions,
  identity?: DatabasePathIdentity,
): boolean {
  const databases = new Set<StateDatabaseHandle>([
    ...retainedDatabaseHandles.values(),
    ...cachedDatabases.values(),
  ]);
  const errors: unknown[] = [];
  let found = false;
  for (const database of databases) {
    if (
      pathname !== undefined &&
      database.path !== pathname &&
      (identity === undefined || databaseIdentities.get(database.db)?.key !== identity.key)
    ) {
      continue;
    }
    found = true;
    try {
      retireZavorthStateDatabaseHandle(database, true, options);
    } catch (error) {
      errors.push(error);
    }
  }
  throwSqliteLifecycleErrors(errors, "Zavorth state database cleanup failed.");
  return found;
}

export function closeZavorthStateDatabaseByPath(
  pathname: string,
  options?: ZavorthStateDatabaseCloseOptions,
): boolean {
  return retireZavorthStateDatabaseHandles(
    resolveDatabasePath({ path: pathname }),
    options,
    asyncResources.identity(pathname),
  );
}

export function closeZavorthStateDatabase(options?: ZavorthStateDatabaseCloseOptions): void {
  retireZavorthStateDatabaseHandles(undefined, options);
}

/** Register a resource owner before it can admit any shared-state worker opens. */
export const registerZavorthStateDatabaseAsyncResource = asyncResources.register;

/** Close the admitted file or its canonical path, retaining first-creation identity getters. */
export function registerZavorthStatePathAsyncResource(
  admission: Pick<ZavorthStateDatabaseReadAdmission, "identity">,
  close: () => Promise<void>,
): () => void {
  return registerZavorthStateDatabaseAsyncResource({
    close(identity) {
      if (
        !identity ||
        identity.key === admission.identity.key ||
        identity.canonicalPath === admission.identity.canonicalPath
      ) {
        return close();
      }
      return Promise.resolve();
    },
  });
}

/** Capture the canonical read generation before any asynchronous worker admission. */
export const captureZavorthStateDatabaseReadAdmission = asyncResources.capture;

export const captureZavorthStateIntegrityAdmission = asyncResources.integrity;

/** Bind worker-created storage to its captured admission without publishing a native handle. */
export function publishZavorthStateDatabaseWorkerAdmission(
  admission: ZavorthStateDatabaseReadAdmission,
  preparedIdentity?: DatabasePathIdentity,
): void {
  if (preparedIdentity) {
    admission.assertCurrent();
  }
  asyncResources.publish(admission.databasePath, preparedIdentity);
  admission.assertCurrent();
}

/** Drain worker resources before native checkpoint/close at one exact path. */
export function closeZavorthStateDatabaseByPathAsync(
  pathname: string,
  options?: ZavorthStateDatabaseCloseOptions,
): Promise<boolean> {
  const resolvedPath = resolveDatabasePath({ path: pathname });
  return asyncResources.close(resolvedPath, async (identity) => {
    await stopZavorthStateDatabaseMaintenance(resolvedPath, identity);
    return retireZavorthStateDatabaseHandles(resolvedPath, options, identity);
  });
}

/**
 * Drain worker-held connections at one path while its native owner stays open.
 * In WAL mode every idle connection holds a shared lock, so native exclusion needs this.
 */
export function closeZavorthStateDatabaseWorkersByPathAsync(pathname: string): Promise<boolean> {
  return asyncResources.close(resolveDatabasePath({ path: pathname }), () => false);
}

/** Orderly lifecycle close; synchronous close remains native/exit cleanup only. */
export async function closeZavorthStateDatabaseAsync(
  options?: ZavorthStateDatabaseCloseOptions,
): Promise<void> {
  await asyncResources.close(undefined, async () => {
    await stopZavorthStateDatabaseMaintenance();
    return retireZavorthStateDatabaseHandles(undefined, options);
  });
}

export function isZavorthStateDatabaseOpen(pathname?: string): boolean {
  if (pathname !== undefined) {
    return cachedDatabases.get(resolveDatabasePath({ path: pathname }))?.db.isOpen === true;
  }
  return Array.from(cachedDatabases.values()).some((database) => database.db.isOpen);
}

/**
 * Close shared state handles and clear terminal failure latches for test isolation.
 * Worker retirement continues after return; await closeZavorthStateDatabaseAsync()
 * before raw SQLite or file access to a database that workers have used.
 */
export function closeZavorthStateDatabaseForTest(): void {
  closeZavorthStateDatabase();
  terminalOpenLatch.clearAll();
}

/**
 * Owners that register with this cache must serve only the published lifecycle.
 * Every runtime chunk shares that lifecycle; only a retired module generation
 * (a re-evaluated test graph whose detached work outlived its file) can differ.
 */
export function assertPublishedZavorthStateDatabaseLifecycle(): void {
  if (readGlobalSingleton(STATE_DATABASE_LIFECYCLE_KEY) !== stateDatabaseLifecycle) {
    throw new Error(
      "Zavorth state database lifecycle is retired; its owners cannot serve the published lifecycle",
    );
  }
}

/** Process-wide owner for cached shared-state handles and terminal open failures. */
export const openClawStateDatabaseCache = {
  assertZavorthStateDatabaseFreshOpenAllowedAtPath,
  assertZavorthStateDatabaseOpenAllowed,
  clearZavorthStateDatabaseOpenFailure,
  closeZavorthStateDatabase,
  closeZavorthStateDatabaseByPath,
  closeZavorthStateDatabaseForTest,
  closeZavorthStateDatabaseHandle,
  closeUnpublishedZavorthStateDatabaseHandle,
  closeStaleCachedZavorthStateDatabase,
  evictCachedZavorthStateDatabase,
  evictZavorthStateDatabaseAfterCorruption,
  getCachedZavorthStateDatabase,
  // Identity only: re-enter retained transaction custody before ordinary access admission.
  peekZavorthStateDatabaseConnection: (pathname: string): EngineConnection | undefined =>
    cachedDatabases.get(resolveDatabasePath({ path: pathname }))?.db,
  withCachedZavorthStateDatabase,
  getZavorthStateDatabaseRecordedFailure: terminalOpenLatch.peek,
  getZavorthStateDatabaseIfOpenAtPath,
  getKnownZavorthStateDatabaseIdentity: asyncResources.knownIdentity,
  isZavorthStateDatabaseOpen,
  /** Only the exact published, open owner carries canonical schema readiness. */
  isZavorthStateDatabaseSchemaReady: (database: ZavorthStateDatabase): boolean =>
    cachedDatabases.get(database.path) === database && database.db.isOpen,
  publishZavorthStateDatabase,
  recordZavorthStateDatabaseOpenFailure,
  recordZavorthStateDatabaseLifecycleOpenError,
  touchStateDatabase,
};

/** Offline removal drains local work and refuses an active native SQLite owner. */
export async function prepareZavorthStateDatabaseRemoval(
  pathname: string,
  assertOwnerCurrent: () => void,
) {
  const databasePath = resolveDatabasePath({ path: pathname });
  const maintenance = getZavorthDatabaseMaintenanceScope();
  if (!maintenance?.ownsSchemaMaintenance) {
    throw new Error("State removal requires the installation's maintenance owner");
  }
  maintenance.assertAdmission();
  const releaseAdmission = asyncResources.holdExclusion(databasePath);
  try {
    await closeZavorthStateDatabaseByPathAsync(databasePath);
    maintenance.assertOwnerCurrent();
    retainSqliteDatabaseRemovalExclusion(databasePath, maintenance);
    maintenance.assertOwnerCurrent();
  } catch (error) {
    releaseAdmission();
    throw error;
  }
  let active = true;
  return {
    assertCurrent() {
      if (!active) {
        throw new Error("State removal admission has been released");
      }
      assertOwnerCurrent();
    },
    release() {
      if (active) {
        active = false;
        releaseAdmission();
      }
    },
  };
}
