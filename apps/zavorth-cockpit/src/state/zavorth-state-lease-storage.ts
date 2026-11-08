import { setTimeout as sleep } from "node:timers/promises";
import { computeBackoff } from "../infra/backoff.js";
import { withEngineStoreAdmission } from "../infra/database-engine/admission-scope.js";
import { isStateDatabaseMaintenanceContention } from "../infra/gateway-state-owner-record.js";
import { captureStateDatabaseAccess } from "../infra/gateway-state-owner.js";
import { isPostgresSqlConnection, type EngineConnection } from "../infra/sql-connection.js";
import { prepareSqliteDatabaseScopedWriteRevisionForPath } from "../infra/sqlite-database-admission.js";
import { isSqliteLockError } from "../infra/sqlite-error-diagnostics.js";
import { extractSqliteTableSchema } from "../infra/sqlite-schema-sql.js";
import type { SqliteTransactionOptions } from "../infra/sqlite-transaction.js";
import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import { retainZavorthStateDatabaseForIdle } from "./zavorth-state-db-cache.js";
import type { ZavorthStateDatabase } from "./zavorth-state-db-contract.js";
import { isStatePostgres } from "./zavorth-state-db-engine.js";
import { runExistingZavorthStateWriteTransaction } from "./zavorth-state-db-existing-write.js";
import { withZavorthStateDatabaseReadOnly } from "./zavorth-state-db-readonly.js";
import {
  openZavorthStateDatabase,
  runZavorthStateWriteTransaction,
  runWithZavorthStateBusyTimeout,
  type ZavorthStateDatabaseOptions,
} from "./zavorth-state-db.js";
import { resolveDatabasePath } from "./zavorth-state-db.paths.js";
import {
  createZavorthStateLeaseLostError,
  toZavorthStateLeaseVerificationError,
} from "./zavorth-state-lease-error.js";
import {
  LEASE_CONTENTION_RETRY_MS,
  LEASE_CONTENTION_RETRY_TIMEOUT_MS,
} from "./zavorth-state-lease-heartbeat-shared.js";
import {
  readZavorthStateLeaseExpiry,
  readZavorthStateLeaseLoss,
  releaseZavorthStateLeaseInTransaction,
  renewZavorthStateLeaseInTransaction,
  stateLeaseWriteScope,
} from "./zavorth-state-lease-store.js";
import type { ZavorthStateLeaseIdentity } from "./zavorth-state-lease.types.js";
import { getZavorthDatabaseMaintenanceScope } from "./zavorth-state-maintenance-context.js";
import { ZAVORTH_STATE_SCHEMA_SQL } from "./zavorth-state-schema.js";
import type { ZavorthStateWorkerContext } from "./zavorth-state-worker-context.types.js";

export type ZavorthStateLeaseNativeSource = {
  context: ZavorthStateWorkerContext;
  identity: DatabasePathIdentity;
  database?: ZavorthStateDatabase;
};

export type ZavorthStateLeaseDatabase = {
  scope: "shared";
  options?: ZavorthStateDatabaseOptions;
  /** Storage compatibility only, never authority. Acquisition still claims the real lease. */
  schemaPolicy?: "existing";
};
const leaseSchema = ["schema_meta", "state_leases"]
  .map((table) =>
    extractSqliteTableSchema(ZAVORTH_STATE_SCHEMA_SQL, table, {
      endMarker: ") STRICT;",
      errorMessage: "Existing lease schema is unavailable.",
    }),
  )
  .join("\n");

export function prepareLeaseDatabase(database: ZavorthStateLeaseDatabase): void {
  if (database.schemaPolicy !== "existing") {
    runWithZavorthStateBusyTimeout(() => undefined, database.options ?? {}, 0);
  }
}

export function resolveLeaseDatabasePath(database: ZavorthStateLeaseDatabase): string {
  return database.schemaPolicy === "existing"
    ? resolveDatabasePath(database.options)
    : openZavorthStateDatabase(database.options).path;
}
function readLeaseDatabase<T>(
  database: ZavorthStateLeaseDatabase,
  operation: (db: EngineConnection) => T,
): T {
  return database.schemaPolicy === "existing"
    ? withZavorthStateDatabaseReadOnly(({ db }) => operation(db), database.options)
    : operation(openZavorthStateDatabase(database.options).db);
}

export function withLeaseWriteTransaction<T>(
  database: ZavorthStateLeaseDatabase,
  operationLabel: string,
  operation: (db: EngineConnection) => T,
  busyTimeoutMs = 0,
  singleStatement?: true,
): T {
  const transactionOptions = {
    operationLabel,
    busyTimeoutMs,
    beginLockFailureReporting: busyTimeoutMs === 0 ? "suppress" : undefined,
  } satisfies SqliteTransactionOptions;
  if (database.schemaPolicy === "existing") {
    return runExistingZavorthStateWriteTransaction(
      ({ db }) => operation(db),
      database.options ?? {},
      { ...transactionOptions, schemaSql: leaseSchema },
    );
  }
  // Native renewal and release are lock primitives; their callers remain outside admission.
  return withEngineStoreAdmission(() => {
    const stateDatabase = database.options?.database ?? openZavorthStateDatabase(database.options);
    return runZavorthStateWriteTransaction(
      ({ db }) => operation(db),
      { ...database.options, database: stateDatabase },
      {
        ...transactionOptions,
        singleStatement:
          singleStatement && !isPostgresSqlConnection(stateDatabase.db) ? true : undefined,
      },
    );
  });
}

export const STATE_LEASE_WRITE_BACKOFF = {
  initialMs: LEASE_CONTENTION_RETRY_MS,
  maxMs: 250,
  factor: 1.5,
  jitter: 0.25,
} as const;

export type ZavorthStateLeaseOwnerIdentity = ZavorthStateLeaseIdentity &
  Parameters<typeof createZavorthStateLeaseLostError>[0] & { leaseLabel: string };

export function createZavorthStateLeaseLostErrorFromDatabase(
  identity: ZavorthStateLeaseOwnerIdentity,
  database: ZavorthStateLeaseDatabase,
  cause?: unknown,
) {
  let loss;
  try {
    loss = readLeaseDatabase(database, (db) => readZavorthStateLeaseLoss(db, identity));
  } catch {
    // Expiry still fences the owner if storage or admission is unavailable.
  }
  return createZavorthStateLeaseLostError(identity, cause, loss);
}

export function renewZavorthStateLease(
  params: ZavorthStateLeaseOwnerIdentity & {
    database: ZavorthStateLeaseDatabase;
    operationLabel: string;
    leaseMs: number;
  },
): number {
  return withLeaseWriteTransaction(
    params.database,
    params.operationLabel === "state.lease" ? "state.lease.renew" : params.operationLabel,
    (db) => {
      const expiresAt = renewZavorthStateLeaseInTransaction(db, params, params.leaseMs);
      if (expiresAt === undefined) {
        throw createZavorthStateLeaseLostError(
          params,
          undefined,
          readZavorthStateLeaseLoss(db, params),
        );
      }
      return expiresAt;
    },
  );
}

export function renewZavorthStateLeaseForHandoff(
  params: Parameters<typeof renewZavorthStateLease>[0],
): number {
  try {
    return renewZavorthStateLease(params);
  } catch (error) {
    if (!isSqliteLockError(error)) {
      throw error;
    }
    return verifyZavorthStateLeaseOwnership(params);
  }
}

function assertZavorthStateLeaseOwnedInDatabase(
  database: EngineConnection,
  params: ZavorthStateLeaseOwnerIdentity,
): number {
  const expiresAt = readZavorthStateLeaseExpiry(database, params);
  if (expiresAt === undefined) {
    throw createZavorthStateLeaseLostError(
      params,
      undefined,
      readZavorthStateLeaseLoss(database, params),
    );
  }
  return expiresAt;
}

export function verifyZavorthStateLeaseOwnership(
  params: ZavorthStateLeaseOwnerIdentity & {
    database?: ZavorthStateLeaseDatabase;
    transaction?: EngineConnection;
  },
): number {
  try {
    if (params.transaction) {
      return assertZavorthStateLeaseOwnedInDatabase(params.transaction, params);
    }
    const database = params.database;
    if (!database) {
      throw new Error("state lease ownership check requires a database");
    }
    const read = () =>
      readLeaseDatabase(database, (db) => assertZavorthStateLeaseOwnedInDatabase(db, params));
    const maintenance = getZavorthDatabaseMaintenanceScope();
    if (isStatePostgres() && maintenance?.ownsSchemaMaintenance) {
      // Doctor's synchronous lease check remains inside its admitted maintenance lifetime.
      maintenance.assertAdmission();
    }
    // Admit only the synchronous lease check; protected operations retain their own SQL boundary.
    return withEngineStoreAdmission(read);
  } catch (error) {
    throw toZavorthStateLeaseVerificationError(params, error);
  }
}

/** Only a live Gateway's retained handle can reuse its complete in-process writer epochs. */
export async function prepareZavorthStateLeaseVerification(
  native: ZavorthStateLeaseNativeSource | undefined,
  identity: ZavorthStateLeaseOwnerIdentity,
) {
  const opened = native?.database;
  // Existing-schema acquisition has no retained handle; maintenance keeps durable checks.
  if (!native || !opened || native.context.maintenanceScope || isPostgresSqlConnection(opened.db)) {
    return undefined;
  }
  const database = opened.db;
  const releaseIdle = retainZavorthStateDatabaseForIdle(opened);
  let retained = false;
  try {
    const source = native.context;
    const access = await captureStateDatabaseAccess(source.admission.databasePath);
    const owner = access.processOwner;
    if (owner?.role !== "gateway") {
      return undefined;
    }
    const assertAccess = await access.prepareAccess();
    const revision = prepareSqliteDatabaseScopedWriteRevisionForPath(
      source.admission.databasePath,
      [stateLeaseWriteScope(identity)],
    );
    if (!revision) {
      return undefined;
    }
    let epoch: number | undefined;
    let expiresAt = 0;
    retained = true;
    return {
      verify() {
        source.admission.assertCurrent();
        owner.assertCurrent();
        assertAccess();
        const before = !database.isOpen || database.isTransaction ? undefined : revision.read();
        // Read the epoch before expiry: a settled renewal can extend this same grant.
        if (before !== undefined && before === epoch && Date.now() < expiresAt) {
          return;
        }
        epoch = undefined;
        const verifiedExpiry = verifyZavorthStateLeaseOwnership({
          ...identity,
          transaction: database,
        });
        if (before !== undefined && before === revision.read()) {
          epoch = before;
          expiresAt = verifiedExpiry;
        }
      },
      release() {
        try {
          revision.release();
        } finally {
          releaseIdle();
        }
      },
    };
  } finally {
    if (!retained) {
      releaseIdle();
    }
  }
}

export function releaseZavorthStateLease(
  params: ZavorthStateLeaseOwnerIdentity & {
    database: ZavorthStateLeaseDatabase;
    operationLabel: string;
  },
): void {
  withLeaseWriteTransaction(
    params.database,
    params.operationLabel === "state.lease" ? "state.lease.release" : params.operationLabel,
    (db) => releaseZavorthStateLeaseInTransaction(db, params),
    0,
    true,
  );
}

export async function releaseZavorthStateLeaseBestEffort(
  params: Parameters<typeof releaseZavorthStateLease>[0],
  execute?: () => Promise<void>,
): Promise<void> {
  const deadline = performance.now() + LEASE_CONTENTION_RETRY_TIMEOUT_MS;
  let attempt = 0;
  while (true) {
    try {
      if (execute) {
        await execute();
      } else {
        releaseZavorthStateLease(params);
      }
      return;
    } catch (error) {
      const now = performance.now();
      if (
        (!isSqliteLockError(error) && !isStateDatabaseMaintenanceContention(error)) ||
        now >= deadline
      ) {
        if (execute) {
          // The async resource owner retains failed cleanup for exact-owner retry.
          throw error;
        }
        return;
      }
      attempt += 1;
      // Cleanup outlives caller scheduling; native timers let competing writers settle.
      await sleep(Math.min(deadline - now, computeBackoff(STATE_LEASE_WRITE_BACKOFF, attempt)));
    }
  }
}
