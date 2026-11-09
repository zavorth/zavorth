import * as SovereignScopeUpgradeModule from "../domains/gateway/catalog/GatewayScopeUpgradeCoordinator.ts";

export const createGatewayScopeUpgradeRuntime = (
  runtimeConfiguration: SovereignScopeUpgradeModule.ScopeUpgradeRuntimeParams,
) => SovereignScopeUpgradeModule.createGatewayScopeUpgradeRuntime(runtimeConfiguration);
