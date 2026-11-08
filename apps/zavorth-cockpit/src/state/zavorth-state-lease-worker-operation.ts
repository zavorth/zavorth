import type { ZavorthStateWorkerLeaseContext } from "./zavorth-state-lease-context.js";
import {
  withZavorthStateLeaseWorkerAdmission,
  withZavorthStateLeasesWorkerAdmission,
  type ZavorthStateLeaseWorkerAuthority,
} from "./zavorth-state-lease-worker-owner.js";
import { prepareZavorthStateLeaseStorageRuntime } from "./zavorth-state-lease-worker-storage.js";
import type { ZavorthStateLeaseIdentity } from "./zavorth-state-lease.types.js";
import type { ZavorthStateWorkerContext } from "./zavorth-state-worker-context.types.js";
import type { DomainScope } from "./zavorth-state-worker-store.types.js";

/** Both importers must resolve their transport before package replacement. */
export async function prepareZavorthStateLeaseWorkerRuntime(): Promise<void> {
  await Promise.all([
    prepareZavorthStateLeaseStorageRuntime(),
    import("./zavorth-state-worker-store.js"),
  ]);
}

/** Retain the actual lease until every admitted worker transaction has settled. */
export function runWithZavorthStateLeaseWorker<T>(
  lease: ZavorthStateWorkerLeaseContext,
  context: ZavorthStateWorkerContext,
  operation: (scope: DomainScope, identity: ZavorthStateLeaseIdentity) => Promise<T>,
  authority?: ZavorthStateLeaseWorkerAuthority,
): Promise<T> {
  return withZavorthStateLeaseWorkerAdmission(
    lease,
    context.admission.databasePath,
    async (admission) => {
      const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
      return runZavorthStateWorkerOperation(
        context,
        (scope) => operation(scope, admission.identity),
        {
          assertCurrent: admission.assertCurrent,
          createAdmission: admission.createAdmission,
          signal: authority?.signal,
        },
      );
    },
    authority,
  );
}

/** Share one actor operation while every original lease retains its native settlement. */
export function runWithZavorthStateLeasesWorker<T>(
  leases: readonly ZavorthStateWorkerLeaseContext[],
  context: ZavorthStateWorkerContext,
  operation: (scope: DomainScope, identities: readonly ZavorthStateLeaseIdentity[]) => Promise<T>,
  authority?: ZavorthStateLeaseWorkerAuthority,
): Promise<T> {
  return withZavorthStateLeasesWorkerAdmission(
    leases,
    context,
    async (admission) => {
      const { runZavorthStateWorkerOperation } = await import("./zavorth-state-worker-store.js");
      admission.assertCurrent();
      return runZavorthStateWorkerOperation(
        context,
        (scope) => operation(scope, admission.identities),
        {
          assertCurrent: admission.assertCurrent,
          createAdmission: admission.createAdmission,
          signal: authority?.signal,
        },
      );
    },
    authority,
  );
}
