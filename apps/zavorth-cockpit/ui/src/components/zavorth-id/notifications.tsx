import { onSettled } from "solid-js";
import { startZavorthIdFeatureLifetime } from "../../lib/zavorth-id/feature-lifetime.ts";
import { bindOwnerApprovalNotifications } from "../../lib/zavorth-id/owner-approval-notifications.ts";
import { useApplication } from "../../lib/reactive/context.ts";

/** Owns the enabled feature's mounted lifetime: approval notifications and open dialogs end with it. */
export function ZavorthIdNotifications() {
  const context = useApplication();
  onSettled(() => {
    const end = startZavorthIdFeatureLifetime();
    const unbind = bindOwnerApprovalNotifications(context.gateway);
    return () => {
      unbind();
      end();
    };
  });
  return null;
}
