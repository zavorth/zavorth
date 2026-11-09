import * as SovereignProfileRpcSupport from "../../domains/identity/profile/testing/ProfileRpcTestSupport.ts";

export const disconnectedGitHub = SovereignProfileRpcSupport.disconnectedGitHub;
export const mockRpc = (handlers: Parameters<typeof SovereignProfileRpcSupport.mockRpc>[0]) =>
  SovereignProfileRpcSupport.mockRpc(handlers);
