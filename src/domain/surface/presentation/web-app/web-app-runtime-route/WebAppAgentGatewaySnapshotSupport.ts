type SnapshotCapableGateway = {
  buildSnapshot: (options: Record<string, unknown>) => unknown;
};

type RuntimeRecord = Record<string, unknown>;

function isRuntimeRecord(value: unknown): value is RuntimeRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
): RuntimeRecord | null {
  if (!isSnapshotCapableGateway(gateway)) {
    return null;
  }
  const snapshot = gateway.buildSnapshot(options);
  return isRuntimeRecord(snapshot) ? snapshot : null;
}
