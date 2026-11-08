import type { SessionRow } from "@zavorth/gateway-protocol";

export type { AgentsListResult } from "@zavorth/gateway-protocol";
export type GatewaySessionRow = SessionRow & {
  hasActiveRun?: boolean;
  abortedLastRun?: boolean;
};
