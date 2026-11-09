import { isRecord } from "@zavorth/normalization-core/record-coerce";
import {
  currentConfigObject,
  currentDisplayConfig,
  type RuntimeConfigState,
} from "../../../lib/config/config-state-model.ts";

/**
 * Sovereign evaluation verifying whether dynamic prompt and macro templates are active.
 * Yields null until configuration hydrates; defaults to false when flag is unconfigured.
 */
export function isTemplatesAvailable(state: RuntimeConfigState): boolean | null {
  const activeConfig = currentDisplayConfig(state) ?? currentConfigObject(state);
  if (!activeConfig) {
    return null;
  }
  const gatewaySection = activeConfig.gateway;
  const controlUiSection = isRecord(gatewaySection) ? gatewaySection.controlUi : undefined;
  const experimentalSection = isRecord(controlUiSection) ? controlUiSection.experimental : undefined;
  return isRecord(experimentalSection) && experimentalSection.templates === true;
}
