import type { DatabasePathIdentity } from "../infra/sqlite-worker-identity.js";
import type { SqliteWorkerStateContext } from "../infra/sqlite-worker-state-context.js";
import { runPluginSharedStateWork } from "../plugins/plugin-shared-state-admission.js";
import {
  getZavorthStateDatabaseTerminalFailureAsync,
  recordZavorthStateDatabaseOpenFailure,
  openClawStateDatabaseCache,
} from "./zavorth-state-db-cache.js";
import { findZavorthStateDatabaseFailure } from "./zavorth-state-db-failure.js";
import type { ZavorthDatabaseMaintenanceScope } from "./zavorth-state-maintenance-context.js";
import type { ZavorthStateWorkerContext } from "./zavorth-state-worker-context.types.js";
import type {
  ZavorthStateWorkerOperations,
  ZavorthStateWorkerOperationOptions as OperationOptions,
} from "./zavorth-state-worker-contract.js";
import { hydrateZavorthStateWorkerError } from "./zavorth-state-worker-error.js";
import {
  retainZavorthStateWorkerLease,
  type ZavorthStateWorkerLease,
} from "./zavorth-state-worker-lease.js";
import {
  runWithCapturedWorkerContext,
  runWithZavorthStateWorkerStore,
} from "./zavorth-state-worker-operation.js";
import { getZavorthStateWorkerOwner as owner } from "./zavorth-state-worker-owner.js";
import type { DomainScope } from "./zavorth-state-worker-store.types.js";

export type { ZavorthStateWorkerLease } from "./zavorth-state-worker-lease.js";

/** Retired cleanup uses the retained owner's backend without renewing read admission. */
export function openZavorthStateWorkerCleanupStore(
  databasePath: string,
  context: SqliteWorkerStateContext,
  assertOwned: () => void,
  identity: DatabasePathIdentity,
  maintenanceScope?: ZavorthDatabaseMaintenanceScope,
) {
  return owner().openCleanup(databasePath, context, assertOwned, identity, maintenanceScope);
}

export async function executeZavorthStateWorker<Key extends keyof ZavorthStateWorkerOperations>(
  context: ZavorthStateWorkerContext,
  command: { type: Key; input: ZavorthStateWorkerOperations[Key]["input"] },
): Promise<ZavorthStateWorkerOperations[Key]["output"]> {
  const result = await runZavorthStateWorkerOperation(context, (scope) => scope.execute(command));
  context.admission.assertCurrent();
  return result;
}

/** Retain the canonical actor for capture callbacks and their terminal writes. */
export function createZavorthStateWorkerLease(
  context: ZavorthStateWorkerContext,
  finalize?: (scope: DomainScope) => Promise<void>,
): ZavorthStateWorkerLease {
  return retainZavorthStateWorkerLease(
    context,
    {
      open: (captured) => owner().open(captured),
      retainOperation: (store, onNativeLost) => owner().retainOperation(store, onNativeLost),
    },
    finalize,
  );
}

/** Retain the actor through its durable result and main-process reconciliation. */
export function runZavorthStateWorkerOperation<T>(
  context: ZavorthStateWorkerContext,
  operation: (scope: DomainScope) => Promise<T>,
  options?: OperationOptions & { existingOnly?: false },
): Promise<T>;
export function runZavorthStateWorkerOperation<T>(
  context: ZavorthStateWorkerContext,
  operation: (scope: DomainScope) => Promise<T>,
  options: OperationOptions & { existingOnly: boolean },
): Promise<T | undefined>;
export async function runZavorthStateWorkerOperation<T>(
  context: ZavorthStateWorkerContext,
  operation: (scope: DomainScope) => Promise<T>,
  options?: OperationOptions,
): Promise<T | undefined> {
  return runPluginSharedStateWork(() =>
    runWithCapturedWorkerContext(context, async () => {
      try {
        options?.signal?.throwIfAborted();
        context.admission.assertCurrent();
        options?.assertCurrent?.();
        const failure = await getZavorthStateDatabaseTerminalFailureAsync(
          context,
          options?.signal,
        );
        if (failure) {
          throw failure;
        }
        context.admission.assertCurrent();
        options?.assertCurrent?.();
        const store = await owner().open(context, options);
        if (!store) {
          options?.signal?.throwIfAborted();
          context.admission.assertCurrent();
          if (options?.existingOnly) {
            return undefined;
          }
          throw new Error("Canonical shared-state worker did not open its database");
        }
        const releaseOperation = owner().retainOperation(store);
        try {
          options?.signal?.throwIfAborted();
          context.admission.assertCurrent();
          options?.assertCurrent?.();
          return await runWithZavorthStateWorkerStore(
            store,
            context,
            operation,
            options?.assertCurrent,
            options?.createAdmission,
            options?.signal,
          );
        } finally {
          // The owner observes retirement; other clients may await this operation's result.
          void releaseOperation();
        }
      } catch (error) {
        const hydrated = hydrateZavorthStateWorkerError(error);
        const failure = findZavorthStateDatabaseFailure(hydrated, context.admission.databasePath);
        if (
          failure &&
          !openClawStateDatabaseCache.getZavorthStateDatabaseRecordedFailure(
            context.admission.databasePath,
          )
        ) {
          try {
            context.admission.assertCurrent();
          } catch {
            // A retired generation cannot publish a refusal against its replacement.
            throw hydrated;
          }
          recordZavorthStateDatabaseOpenFailure(context.admission.databasePath, failure);
        }
        throw hydrated;
      }
    }),
  );
}
