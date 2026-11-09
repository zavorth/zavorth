import type * as SovereignGatewayContracts from "../domains/gateway/planning/GatewayConnectionPlanner.ts";
import * as SovereignGatewayErrors from "../domains/gateway/planning/GatewayConnectionErrors.ts";
import * as SovereignGatewayClientModule from "../domains/gateway/client/ZavorthGatewayClient.ts";

export type GatewayEventFrame = SovereignGatewayClientModule.GatewayEventFrame;
export const GatewayRequestError = SovereignGatewayErrors.GatewayRequestError;
export const resolveGatewayErrorDetailCode = (
  errorCandidate: { details?: unknown } | null | undefined,
): string | null => SovereignGatewayErrors.resolveGatewayErrorDetailCode(errorCandidate);

export type GatewayBrowserClientOptions = SovereignGatewayContracts.GatewayBrowserClientOptions;
export type GatewayControlUiPluginTab = SovereignGatewayContracts.GatewayControlUiPluginTab;
export type GatewayControlUiPluginWidgetKind = SovereignGatewayContracts.GatewayControlUiPluginWidgetKind;
export type GatewayEventListener = SovereignGatewayContracts.GatewayEventListener;
export type GatewayHelloOk = SovereignGatewayContracts.GatewayHelloOk;

export class GatewayBrowserClient extends SovereignGatewayClientModule.ZavorthGatewayClient {}
