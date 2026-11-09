import { resolveSafeTimeoutDelayMs } from "@zavorth/gateway-client/browser";

export const SOVEREIGN_GATEWAY_HEARTBEAT_DEFAULT_INTERVAL_MS = 30_000;
export const SOVEREIGN_GATEWAY_HEARTBEAT_MIN_WATCH_INTERVAL_MS = 1_000;

export class GatewayHeartbeatPolicyCoordinator {
  public static calculateMaxSilenceWindowMs(advertisedTickIntervalMs?: number): number {
    const isFinitePositiveNumber = typeof advertisedTickIntervalMs === "number" &&
      Number.isFinite(advertisedTickIntervalMs) &&
      advertisedTickIntervalMs > 0;

    const baseIntervalMs = isFinitePositiveNumber
      ? advertisedTickIntervalMs
      : SOVEREIGN_GATEWAY_HEARTBEAT_DEFAULT_INTERVAL_MS;

    const safeIntervalMs = resolveSafeTimeoutDelayMs(baseIntervalMs, {
      minMs: SOVEREIGN_GATEWAY_HEARTBEAT_MIN_WATCH_INTERVAL_MS,
    });

    return safeIntervalMs * 2;
  }
}

export function resolveMaxInboundSilenceMs(advertisedTickIntervalMs: number | undefined): number {
  return GatewayHeartbeatPolicyCoordinator.calculateMaxSilenceWindowMs(advertisedTickIntervalMs);
}
