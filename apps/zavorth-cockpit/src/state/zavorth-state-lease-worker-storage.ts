import { throwSqliteLifecycleErrors } from "../infra/sqlite-lifecycle-errors.js";
import {
  createSqliteWorkerWriteAdmission,
  type SqliteWorkerStore,
} from "../infra/sqlite-worker-store.js";
import { openZavorthStateDatabase } from "./zavorth-state-db.js";
import type { ZavorthStateLeaseLifecycleOperations } from "./zavorth-state-lease-context.js";
import { ZavorthStateLeaseError } from "./zavorth-state-lease-error.js";
import { leaseHeartbeatState } from "./zavorth-state-lease-heartbeat-shared.js";
import { startZavorthStateLeaseTimer } from "./zavorth-state-lease-heartbeat.js";
import {
  resolveLeaseDatabasePath,
  type ZavorthStateLeaseDatabase,
  type ZavorthStateLeaseNativeSource,
} from "./zavorth-state-lease-storage.js";
import type {
  createZavorthStateLeaseWorkerOwner,
  WorkerLeaseScope,
} from "./zavorth-state-lease-worker-owner.js";
import type {
  ZavorthStateLeaseAcquisition,
  ZavorthStateLeaseIdentity,
} from "./zavorth-state-lease.types.js";
import { captureZavorthStateWorkerContext } from "./zavorth-state-worker-context.js";
import type { ZavorthStateWorkerContext } from "./zavorth-state-worker-context.types.js";

export async function acquireLease(
  database: ZavorthStateLeaseDatabase,
  input: {
    identity: ZavorthStateLeaseIdentity;
    leaseMs: number;
    operationLabel: string;
    processBound?: boolean;
  },
  assertCurrent: () => void,
  signal?: AbortSignal,
  captureSource?: (source: ZavorthStateLeaseNativeSource) => void,
) {
  if (database.options?.readOnly) {
    throw new Error("State lease acquisition requires writable storage");
  }
  if (database.schemaPolicy === "existing" && database.options?.database) {
    throw new Error("Existing-state writes require their own tracked writable connection.");
  }
  const opened =
    database.schemaPolicy === "existing" ? undefined : openZavorthStateDatabase(database.options);
  const context = captureZavorthStateWorkerContext({
    ...database.options,
    path: opened?.path ?? resolveLeaseDatabasePath(database),
  });
  const sourceIdentity = Object.freeze({ ...context.admission.identity });
  const assertAdmission = () => {
    context.admission.assertCurrent();
    assertCurrent();
    // The worker cannot join a transaction held by the caller's verification handle.
    if (opened?.db.isTransaction) {
      throw new ZavorthStateLeaseError("State lease acquisition requires no active transaction", {
        code: "ZAVORTH_STATE_LEASE_INVALID_INPUT",
      });
    }
  };
  const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
  assertAdmission();
  const result = await runZavorthStateWorkerOperation(
    context,
    (scope) =>
      scope.execute(
        {
          type: "stateLease.acquire",
          input: { ...input, schemaPolicy: database.schemaPolicy },
        },
        { signal },
      ),
    {
      existingOnly: database.schemaPolicy === "existing",
      assertCurrent: assertAdmission,
      createAdmission: createSqliteWorkerWriteAdmission(assertAdmission, [
        context.admission.databasePath,
      ]),
    },
  );
  if (!result) {
    throw new Error("State lease acquisition requires an existing database");
  }
  if (result.kind === "acquired") {
    assertAdmission();
    captureSource?.({ context, identity: sourceIdentity, database: opened });
  }
  return result;
}

type LeaseWorkerOwner = ReturnType<typeof createZavorthStateLeaseWorkerOwner>;
type LeaseWorkerOperation<T> = (
  scope: Pick<SqliteWorkerStore<ZavorthStateLeaseLifecycleOperations>, "execute">,
  identity: ZavorthStateLeaseIdentity,
) => Promise<T>;

/** Keep this importer's admission and release code available across package replacement. */
export async function prepareZavorthStateLeaseStorageRuntime(): Promise<void> {
  await Promise.all([
    import("./zavorth-state-worker-store.js"),
    import("../infra/sqlite-worker-identity.js"),
    import("../infra/sqlite-worker-store.js"),
  ]);
}

function admittedWorkerOperation<T>(
  context: ZavorthStateWorkerContext,
  operation: LeaseWorkerOperation<T>,
) {
  return async (admission: WorkerLeaseScope): Promise<T> => {
    const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
    return runZavorthStateWorkerOperation(
      context,
      (scope) => operation(scope, admission.identity),
      { assertCurrent: admission.assertCurrent, createAdmission: admission.createAdmission },
    );
  };
}

/** Preserve the original admission, maintenance scope and coordinator runtime. */
export function createZavorthStateLeaseWorkerStorage(
  context: ZavorthStateWorkerContext,
  processBound = false,
) {
  const storage = {
    path: context.admission.databasePath,
    assertCurrent() {
      context.maintenanceScope?.assertAdmission();
      context.admission.assertCurrent();
    },
    async withRetainedStartup<T>(
      operation: (startupContext: ZavorthStateWorkerContext) => Promise<T>,
      assertCurrent: () => void,
    ): Promise<T> {
      assertCurrent();
      const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
      return runZavorthStateWorkerOperation(context, () => operation(context), { assertCurrent });
    },
    acquire(
      owner: LeaseWorkerOwner,
      leaseMs: number,
      operationLabel: string,
      signal?: AbortSignal,
      observeExpiry = false,
    ): Promise<ZavorthStateLeaseAcquisition> {
      return owner.runLifecycle(
        "acquire",
        admittedWorkerOperation(context, (scope, identity) =>
          scope.execute(
            {
              type: "stateLease.acquire",
              input: {
                identity,
                leaseMs,
                operationLabel,
                processBound,
                ...(observeExpiry ? { observeExpiry: true as const } : {}),
              },
            },
            { signal },
          ),
        ),
      );
    },
    verify(owner: LeaseWorkerOwner, signal?: AbortSignal): Promise<number> {
      return owner.runLifecycle(
        "verify",
        admittedWorkerOperation(context, (scope, identity) =>
          scope.execute({ type: "stateLease.verify", input: { identity } }, { signal }),
        ),
      );
    },
    renew(
      owner: LeaseWorkerOwner,
      leaseMs: number,
      operationLabel: string,
      signal?: AbortSignal,
    ): Promise<number> {
      return owner.runLifecycle(
        "renew",
        admittedWorkerOperation(context, (scope, identity) =>
          scope.execute(
            {
              type: "stateLease.renew",
              input: { identity, leaseMs, operationLabel },
            },
            { signal },
          ),
        ),
      );
    },
    startTimer(
      owner: LeaseWorkerOwner,
      params: {
        identity: { scope: string; key: string };
        observation: BigInt64Array<SharedArrayBuffer>;
        leaseMs: number;
        heartbeatMs: number;
        operationLabel: string;
        signal: AbortSignal;
        onLost(error: unknown): void;
      },
    ): ReturnType<typeof startZavorthStateLeaseTimer> & {
      verify(): Promise<number>;
      renew(): Promise<number>;
    } {
      const renew = () =>
        storage.renew(owner, params.leaseMs, params.operationLabel, params.signal);
      const timer = startZavorthStateLeaseTimer({
        identity: params.identity,
        observation: params.observation,
        leaseMs: params.leaseMs,
        heartbeatMs: params.heartbeatMs,
        renew,
        onRenewError(error) {
          try {
            owner.rethrowIfUncertain(error, undefined);
          } catch (uncertainty) {
            params.onLost(uncertainty);
            return;
          }
          if (
            (error instanceof ZavorthStateLeaseError &&
              error.code === "ZAVORTH_STATE_LEASE_LOST") ||
            Number(Atomics.load(params.observation, leaseHeartbeatState.expiresAt)) <= Date.now()
          ) {
            params.onLost(error);
          }
        },
        onLost: (error) => params.onLost(error),
      });
      return {
        ...timer,
        verify: () => storage.verify(owner, params.signal),
        renew,
      };
    },
    release(owner: LeaseWorkerOwner, operationLabel: string): Promise<void> {
      return owner.runLifecycle("release", async (admission) => {
        const { runSqliteWorkerStoreOperation } = await import("../infra/sqlite-worker-store.js");
        const { openZavorthStateWorkerCleanupStore } =
          await import("./zavorth-state-worker-store.js");
        const expectedIdentity = context.admission.identity;
        admission.assertCurrent();
        const cleanupContext = {
          environment: context.environment,
          existingSchemaPath: context.existingSchemaPath,
          stateIntegrity: context.stateIntegrity,
        };
        // Canonical close seals reads first; this owner retains only release authority.
        const store = await openZavorthStateWorkerCleanupStore(
          storage.path,
          cleanupContext,
          admission.assertCurrent,
          expectedIdentity,
          context.maintenanceScope,
        );
        if (!store) {
          throw new Error("State lease cleanup lost its original database");
        }
        const errors: unknown[] = [];
        try {
          await runSqliteWorkerStoreOperation(
            store,
            (scope) =>
              scope.execute({
                type: "stateLease.release",
                input: {
                  identity: admission.identity,
                  operationLabel,
                  databaseIdentity: expectedIdentity.key,
                },
              }),
            cleanupContext,
            admission.assertCurrent,
            admission.createAdmission,
          );
        } catch (error) {
          errors.push(error);
        }
        try {
          await store.close();
        } catch (error) {
          errors.push(error);
        }
        throwSqliteLifecycleErrors(errors, "State lease release and worker close failed");
      });
    },
  };
  return storage;
}
