import * as SovereignHeartbeatPolicy from "../domains/gateway/transport/GatewayHeartbeatPolicy.ts";

export const resolveMaxInboundSilenceMs = (inboundHeartbeatCadenceMs?: number): number =>
  SovereignHeartbeatPolicy.resolveMaxInboundSilenceMs(inboundHeartbeatCadenceMs);
