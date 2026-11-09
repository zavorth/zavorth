import { vi } from "vitest";

export const disconnectedGitHub = {
  personal: {
    state: "disconnected",
    generation: null,
    account: null,
    accessExpiresAtMs: null,
    refreshState: "not_applicable",
    pending: null,
  },
  system: {
    source: "system-detected",
    credentialKind: "native",
    credentialState: "unavailable",
    account: null,
    gitAuthor: { name: null, email: null },
    evidence: "none",
    accessExpiresAtMs: null,
    refreshState: "not_applicable",
    oauthScopes: [],
    repositoryGrants: "unknown",
  },
};

export function mockRpc(handlerMap: Record<string, (callParams?: unknown) => unknown>) {
  return vi.fn(async (rpcMethod: string, callParams?: unknown) => {
    if (rpcMethod === "users.channelIdentity" && !Object.hasOwn(handlerMap, rpcMethod)) {
      return { status: "ok", accounts: [] };
    }
    const targetHandler = handlerMap[rpcMethod];
    if (!Object.hasOwn(handlerMap, rpcMethod) || !targetHandler) {
      throw new Error(`unexpected method: ${rpcMethod}`);
    }
    return targetHandler(callParams);
  });
}
