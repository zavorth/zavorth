import {
  ZAVORTH_PACKAGE_LIFECYCLE_LEASE_SCOPE,
  zavorthPackageLifecycleLeaseKey,
  type ZavorthPackageLifecycleArtifact,
} from "./zavorth-package-lifecycle-lease-key.js";
import type { ZavorthStateDatabaseOptions } from "./zavorth-state-db.js";
import { ZavorthStateLeaseError } from "./zavorth-state-lease-error.js";
import {
  withZavorthStateLeaseAsync,
  type ZavorthStateAsyncLeaseContext,
} from "./zavorth-state-lease.js";
import { captureZavorthStateWorkerContext } from "./zavorth-state-worker-context.js";

export type ZavorthPackageLifecycleLeaseIdentity = {
  scope: typeof ZAVORTH_PACKAGE_LIFECYCLE_LEASE_SCOPE;
  key: string;
  owner: string;
};

export type ZavorthPackageLifecycleLease = {
  identity: ZavorthPackageLifecycleLeaseIdentity;
  assertCurrent: () => void;
  assertOwned: () => Promise<void>;
  release: () => Promise<void> | void;
};

type ZavorthPackageLifecycleLeaseOptions = ZavorthStateDatabaseOptions & {
  required?: boolean;
};

/** Add holds this lease while it commits package references through the state worker. */
export async function acquireZavorthPackageLifecycleLease(
  artifact: ZavorthPackageLifecycleArtifact,
  options: ZavorthPackageLifecycleLeaseOptions = {},
): Promise<ZavorthPackageLifecycleLease | null> {
  const ready = Promise.withResolvers<ZavorthPackageLifecycleLease>();
  const released = Promise.withResolvers<void>();
  let active = true;
  const operation = withZavorthPackageLifecycleLease(
    artifact,
    async (lease, identity) => {
      ready.resolve({
        identity,
        assertCurrent: () => {
          if (!active) {
            throw new Error("Package lifecycle lease has been released.");
          }
          lease.assertCurrent();
        },
        assertOwned: async () => {
          if (!active) {
            throw new Error("Package lifecycle lease has been released.");
          }
          await lease.assertOwned();
          if (!active) {
            throw new Error("Package lifecycle lease has been released.");
          }
        },
        release: async () => {
          if (active) {
            active = false;
            released.resolve();
          }
          await operation;
        },
      });
      await released.promise;
    },
    options,
  );
  void operation.catch((error: unknown) => ready.reject(error));
  try {
    return await ready.promise;
  } catch (error) {
    if (
      options.required ||
      (error instanceof ZavorthStateLeaseError && error.code === "ZAVORTH_STATE_LEASE_HELD")
    ) {
      throw error;
    }
    return null;
  }
}

/** Retain shared artifact ownership through asynchronous work and worker settlement. */
export function withZavorthPackageLifecycleLease<T>(
  artifact: ZavorthPackageLifecycleArtifact,
  operation: (
    lease: ZavorthStateAsyncLeaseContext,
    identity: ZavorthPackageLifecycleLeaseIdentity,
  ) => Promise<T>,
  options: ZavorthStateDatabaseOptions & { signal?: AbortSignal } = {},
): Promise<T> {
  const context = captureZavorthStateWorkerContext({
    env: options.env,
    path: options.database?.path ?? options.path,
  });
  return withZavorthStateLeaseAsync(
    {
      scope: ZAVORTH_PACKAGE_LIFECYCLE_LEASE_SCOPE,
      key: zavorthPackageLifecycleLeaseKey(artifact),
      leaseMs: 5 * 60_000,
      waitMs: 0,
      signal: options.signal,
      leaseLabel: "Zavorth package lifecycle",
      operationLabel: "zavorth.package.lifecycle",
    },
    context,
    (lease, identity) => {
      return operation(lease, {
        scope: ZAVORTH_PACKAGE_LIFECYCLE_LEASE_SCOPE,
        key: identity.key,
        owner: identity.owner,
      });
    },
  );
}
