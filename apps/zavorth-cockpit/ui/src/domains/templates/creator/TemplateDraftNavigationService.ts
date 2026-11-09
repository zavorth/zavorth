import type { ApplicationContext } from "../../../app/context.ts";
import { currentConfigObject } from "../../../lib/config/config-state-model.ts";
import { canCallGatewayMethod } from "../../../lib/gateway-methods.ts";
import { resolveLabFeatureState } from "../../../pages/labs/labs-feature-state.ts";
import { TEMPLATES_LAB_FEATURE } from "../../../pages/labs/templates-lab-feature.ts";

export interface TemplateDraftTarget {
  agentId: string;
  draftId?: string;
}

export function canCreateTemplateDraft(context: ApplicationContext): boolean {
  const hasCreatePermission = canCallGatewayMethod(
    context.gateway.snapshot,
    "templates.drafts.create",
    "operator.admin",
  );
  const hasSendPermission = canCallGatewayMethod(
    context.gateway.snapshot,
    "chat.send",
    "operator.write",
  );
  const isLabFeatureActive = resolveLabFeatureState(
    currentConfigObject(context.runtimeConfig.state),
    TEMPLATES_LAB_FEATURE,
  ).enabled;

  return hasCreatePermission && hasSendPermission && isLabFeatureActive;
}

export function templateDraftTargetFromSearch(searchQueryString: string): TemplateDraftTarget | null {
  const queryParams = new URLSearchParams(searchQueryString);
  const draftIdParam = queryParams.get("draft");
  const agentIdParam = draftIdParam ? queryParams.get("agent") : queryParams.get("create");

  if (!agentIdParam) {
    return null;
  }
  return {
    agentId: agentIdParam,
    ...(draftIdParam ? { draftId: draftIdParam } : {}),
  };
}
