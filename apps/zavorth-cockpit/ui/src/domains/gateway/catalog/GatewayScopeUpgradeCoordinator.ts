import type { GatewayProtocolRequestOptions } from "@zavorth/gateway-client/browser";
import { GatewayScopeUpgrade } from "@zavorth/gateway-client/scope-upgrade";
import {
  clearDeviceAuthToken,
  loadDeviceAuthToken,
  storeDeviceAuthToken,
} from "../../../lib/nodes/index.ts";

export type ScopeUpgradeRuntimeParams = {
  gatewayUrl: string;
  request: (
    methodName: string,
    requestParams?: unknown,
    options?: GatewayProtocolRequestOptions,
  ) => Promise<unknown>;
  reconnect: () => void;
};

export function createGatewayScopeUpgradeRuntime(params: ScopeUpgradeRuntimeParams): GatewayScopeUpgrade {
  return new GatewayScopeUpgrade({
    request: params.request,
    tokenStore: {
      load: ({ deviceId, role }) =>
        loadDeviceAuthToken({
          deviceId,
          gatewayUrl: params.gatewayUrl,
          role,
        }),
      store: ({ deviceId, role, token, scopes }) => {
        storeDeviceAuthToken({
          deviceId,
          gatewayUrl: params.gatewayUrl,
          role,
          token,
          scopes,
        });
      },
      clear: ({ deviceId, role }) =>
        clearDeviceAuthToken({
          deviceId,
          gatewayUrl: params.gatewayUrl,
          role,
        }),
    },
    reconnect: params.reconnect,
  });
}
