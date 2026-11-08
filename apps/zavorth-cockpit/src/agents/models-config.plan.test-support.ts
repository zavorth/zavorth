import type { ZavorthConfig } from "../config/types.zavorth.js";
import { planZavorthModelsJson, type PreparedModelsConfigContext } from "./models-config.plan.js";

type PreparedPlanParams = Parameters<typeof planZavorthModelsJson>[0];
type FlatPreparedContext = Omit<
  PreparedModelsConfigContext,
  "discoveryAuthConfig" | "sourceConfigForSecrets" | "envFingerprint"
> & {
  discoveryAuthConfig?: ZavorthConfig;
  sourceConfigForSecrets?: ZavorthConfig;
};
type PlanParams = Omit<PreparedPlanParams, "context" | "existingRaw" | "existingParsed"> &
  FlatPreparedContext & {
    existingRaw?: string;
    existingParsed?: unknown;
  };

export function planModelsJsonForTest(params: PlanParams) {
  const {
    authStore,
    existingRaw = "",
    existingParsed = null,
    pluginCatalogs,
    ...contextParams
  } = params;
  return planZavorthModelsJson({
    context: {
      ...contextParams,
      discoveryAuthConfig: params.discoveryAuthConfig ?? params.cfg,
      sourceConfigForSecrets: params.sourceConfigForSecrets ?? params.cfg,
      envFingerprint: params.env,
    },
    ...(authStore ? { authStore } : {}),
    existingRaw,
    existingParsed,
    ...(pluginCatalogs ? { pluginCatalogs } : {}),
  });
}
