import type { ZavorthStateDatabaseOptions } from "../state/zavorth-state-db.js";
import {
  withZavorthStateLeaseAsync,
  type ZavorthStateAsyncLeaseContext,
} from "../state/zavorth-state-lease.js";
import { captureZavorthStateWorkerContext } from "../state/zavorth-state-worker-context.js";

const MCP_LIFECYCLE_LEASE_SCOPE = "core:zavorth-mcp-lifecycle";
const MCP_LIFECYCLE_LEASE_MS = 5 * 60_000;
const MCP_LIFECYCLE_WAIT_MS = 10 * 60_000;

type McpLifecycleLeaseOptions = Pick<ZavorthStateDatabaseOptions, "env" | "path">;

/** Serialize ownership decisions and global config mutations for one MCP server. */
export async function withMcpLifecycleLease<T>(
  name: string,
  options: McpLifecycleLeaseOptions,
  run: (lease: ZavorthStateAsyncLeaseContext) => Promise<T>,
): Promise<T> {
  return await withZavorthStateLeaseAsync(
    {
      scope: MCP_LIFECYCLE_LEASE_SCOPE,
      key: name.trim(),
      leaseMs: MCP_LIFECYCLE_LEASE_MS,
      waitMs: MCP_LIFECYCLE_WAIT_MS,
      leaseLabel: "Template MCP lifecycle lease",
      operationLabel: "templates.mcp.lifecycle.lease",
    },
    captureZavorthStateWorkerContext(options),
    run,
  );
}
