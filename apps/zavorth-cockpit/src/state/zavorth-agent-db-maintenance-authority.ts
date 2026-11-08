import { AsyncLocalStorage } from "node:async_hooks";
import type { ZavorthStateLeaseContext } from "./zavorth-state-lease-context.js";

export const agentDatabaseMaintenanceAuthority = new AsyncLocalStorage<{
  authority: ZavorthStateLeaseContext;
  databasePath: string;
  assertScopeCurrent?: () => void;
}>();

export class AgentDatabaseMaintenanceRequiredError extends Error {
  override name = "AgentDatabaseMaintenanceRequiredError";
}

/** Revalidate the held lease, including immediately before committing a versioned rebuild. */
export function assertAgentDatabaseMaintenanceAuthority(
  expected?: ZavorthStateLeaseContext,
): void {
  const authority = agentDatabaseMaintenanceAuthority.getStore()?.authority;
  if (!authority || (expected && authority !== expected)) {
    const ErrorType = authority ? Error : AgentDatabaseMaintenanceRequiredError;
    throw new ErrorType(
      "Agent database migration requires stopped-writer maintenance; stop active agents and run zavorth doctor --fix.",
    );
  }
  authority.assertOwned();
  agentDatabaseMaintenanceAuthority.getStore()?.assertScopeCurrent?.();
}
