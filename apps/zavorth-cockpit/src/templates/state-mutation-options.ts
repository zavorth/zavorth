import type { ZavorthStateDatabaseOptions } from "../state/zavorth-state-db-contract.js";
import type { ZavorthStateWorkerLeaseContext } from "../state/zavorth-state-lease-context.js";
import type { ZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.types.js";

export type TemplateMutationStateOptions = ZavorthStateDatabaseOptions & {
  stateMode?: "worker";
  assertCurrent?: () => void;
  prepareEffect?: () => Promise<void>;
  leaseSet?: {
    context: ZavorthStateWorkerContext;
    leases: readonly ZavorthStateWorkerLeaseContext[];
  };
};
