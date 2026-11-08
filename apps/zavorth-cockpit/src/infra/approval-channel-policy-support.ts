import type { ChannelApprovalCapability } from "../channels/plugins/types.adapters.js";
import type { ZavorthConfig } from "../config/types.zavorth.js";

/** Older channel plugins cannot enforce reviewer policy added by a newer host. */
export function canChannelEnforcePluginReviewerPolicy(
  cfg: ZavorthConfig,
  channel: string,
  capability:
    | Pick<ChannelApprovalCapability, "supportsScopedPluginApprovalApprovers">
    | null
    | undefined,
): boolean {
  return (
    !Object.hasOwn(cfg.approvals?.plugin ?? {}, channel) ||
    capability?.supportsScopedPluginApprovalApprovers === true
  );
}
