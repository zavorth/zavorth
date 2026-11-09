import * as SovereignConnectPlanModule from "../domains/gateway/planning/GatewayConnectionPlanner.ts";

export type GatewayControlUiPluginTab = SovereignConnectPlanModule.GatewayControlUiPluginTab;
export type GatewayControlUiPluginWidgetKind = SovereignConnectPlanModule.GatewayControlUiPluginWidgetKind;
export type GatewayHelloOk = SovereignConnectPlanModule.GatewayHelloOk;
export type GatewayBrowserClientOptions = SovereignConnectPlanModule.GatewayBrowserClientOptions;
export type GatewayEventListener = SovereignConnectPlanModule.GatewayEventListener;
export type GatewayBrowserConnectOptions = SovereignConnectPlanModule.GatewayBrowserConnectOptions;
export type ConnectPlan = SovereignConnectPlanModule.ConnectPlan;

export const CONTROL_UI_OPERATOR_ROLE = SovereignConnectPlanModule.CONTROL_UI_OPERATOR_ROLE;
export const CONTROL_UI_OPERATOR_SCOPES = SovereignConnectPlanModule.CONTROL_UI_OPERATOR_SCOPES;

export const deriveLegacyV4RecoveryScope = (rawSeedMaterial: string | undefined): Promise<string> =>
  SovereignConnectPlanModule.deriveLegacyV4RecoveryScope(rawSeedMaterial);

export const selectBrowserGatewayConnectAuth = (
  clientOptions: SovereignConnectPlanModule.GatewayBrowserConnectOptions,
  identityParams: { role: string; deviceId: string },
  isRemoteIngressRoute: boolean,
  retryDeviceTokenActive: boolean,
) => SovereignConnectPlanModule.selectBrowserGatewayConnectAuth(clientOptions, identityParams, isRemoteIngressRoute, retryDeviceTokenActive);

export const buildBrowserGatewayConnectPlan = (
  connectPlanInput: Parameters<typeof SovereignConnectPlanModule.buildBrowserGatewayConnectPlan>[0],
): Promise<SovereignConnectPlanModule.ConnectPlan> => SovereignConnectPlanModule.buildBrowserGatewayConnectPlan(connectPlanInput);
