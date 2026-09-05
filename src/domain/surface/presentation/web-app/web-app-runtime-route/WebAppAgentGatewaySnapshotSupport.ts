type SnapshotCapableGateway = {
  buildSnapshot: (options: Record<string, unknown>) => unknown;
};

function isSnapshotCapableGateway(gateway: unknown): gateway is SnapshotCapableGateway {
  return typeof (gateway as SnapshotCapableGateway | null | undefined)?.buildSnapshot === 'function';
}

/**
 * Reads an optional agent-gateway snapshot without assuming the gateway exposes
 * the snapshot capability. Gateways are pluggable (minimal profiles, test doubles,
 * third-party adapters may only implement handle/approve/reject), so capability
 * probing keeps read-only snapshot paths from failing closed with a 500.
 * Genuine snapshot failures still propagate to the caller.
 */
export function readAgentGatewaySnapshot(
  gateway: unknown,
  options: Record<string, unknown>,
): unknown | null {
  if (!isSnapshotCapableGateway(gateway)) {
    return null;
  }
  return gateway.buildSnapshot(options) || null;
}
