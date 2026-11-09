import { createLazyImportLoader } from "../../../../../src/shared/lazy-promise.js";
import type { ApplicationContext } from "../../../app/context.ts";
import { t } from "../../../i18n/index.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { showToast } from "../../../lib/toast.ts";
import { templateCreatorOwner, type CreatorOwner } from "./TemplateCreatorPublicationService.ts";
import { canCreateTemplateDraft } from "./TemplateDraftNavigationService.ts";

const lazyFlowModule = createLazyImportLoader(() => import("./TemplateCreatorFlowService.ts"));

async function executeCreatorBootstrapping(context: ApplicationContext, owner: CreatorOwner): Promise<void> {
  const loadOutcome = await lazyFlowModule.load().then(
    (moduleExports) => ({ moduleExports }),
    (loadErr: unknown) => ({ loadErr }),
  );
  owner.loading = false;
  const pendingDescriptor = owner.pending;
  if (!pendingDescriptor) {
    return;
  }
  const { agentId, client, revision } = pendingDescriptor;
  const isCandidateValid = () =>
    owner.pending === pendingDescriptor &&
    context.gateway.snapshot.client === client &&
    context.gateway.connectionRevision === revision &&
    canCreateTemplateDraft(context);

  try {
    if (isCandidateValid()) {
      if ("loadErr" in loadOutcome) {
        throw loadOutcome.loadErr;
      }
      const flowInstance = loadOutcome.moduleExports.templateCreatorFlow(context);
      if (isCandidateValid()) {
        await flowInstance.start(agentId);
      }
    }
  } catch (executionErr) {
    if (isCandidateValid()) {
      showToast({
        severity: "error",
        message: formatUiError(executionErr),
        actionLabel: t("common.retry"),
        onAction: () => startTemplateCreator(context, agentId),
      });
    }
  } finally {
    if (owner.pending === pendingDescriptor) {
      owner.pending = null;
    }
  }
}

export function startTemplateCreator(context: ApplicationContext, agentId: string): void {
  const activeClient = context.gateway.snapshot.client;
  if (!activeClient || !canCreateTemplateDraft(context)) {
    return;
  }
  const creatorOwner = templateCreatorOwner(context);
  const connRev = context.gateway.connectionRevision;

  if (
    creatorOwner.flow?.busy === "starting" ||
    (creatorOwner.pending?.client === activeClient && creatorOwner.pending.revision === connRev)
  ) {
    return;
  }

  creatorOwner.pending = { agentId, client: activeClient, revision: connRev };
  if (!creatorOwner.loading) {
    creatorOwner.loading = true;
    void executeCreatorBootstrapping(context, creatorOwner);
  }
}

export function templateCreatorAction(
  context: ApplicationContext,
  agentId: string | undefined,
): (() => void) | undefined {
  if (!agentId || !canCreateTemplateDraft(context)) {
    return undefined;
  }
  return () => startTemplateCreator(context, agentId);
}
