import type { ApplicationConfigCapability } from "../../../app/config.ts";
import { registerSettingsEnglish } from "../../../i18n/locales/en-settings.ts";
import { updateAgentIdentity } from "../../../lib/agents/mutations.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { assertUploadsEnabled, uploadsDisabledMessage, uploadsEnabled } from "../../../lib/uploads.ts";
import { fileToAvatarDataUrl } from "./AgentAvatarImageService.ts";
import type {
  AgentIdentityDraft,
  AgentIdentityEditorHost,
  AgentIdentityOutcome,
  AvatarDataUrlResult,
  SaveIdentityDraftParameters,
} from "./AgentIdentityContracts.ts";

registerSettingsEnglish();

const ACTIVE_SELECTION_TRACKER = new WeakMap<AgentIdentityEditorHost, symbol>();

const REJECTION_TRANSLATION_MAP = {
  unusable: "agents.identity.imageUnusable",
  "too-detailed": "agents.identity.imageTooDetailed",
} as const satisfies Record<Extract<AvatarDataUrlResult, { ok: false }>["reason"], string>;

export function identityDraftStatus(draft: AgentIdentityDraft): "incomplete" | "empty" | "ready" {
  const isNameInvalid = draft.name !== null && !draft.name.trim();
  const isEmojiInvalid = draft.emoji !== null && !draft.emoji.trim();
  if (isNameInvalid || isEmojiInvalid) {
    return "incomplete";
  }
  const isCompletelyEmpty = draft.name === null && draft.emoji === null && draft.avatar === null;
  return isCompletelyEmpty ? "empty" : "ready";
}

export function resetIdentityDraft(hostState: AgentIdentityEditorHost): void {
  ACTIVE_SELECTION_TRACKER.delete(hostState);
  hostState.identityDraft = { name: null, emoji: null, avatar: null };
  hostState.identitySaving = false;
  hostState.identityOutcome = null;
}

export function setIdentityDraftField(
  hostState: AgentIdentityEditorHost,
  fieldKey: "name" | "emoji",
  updatedValue: string,
): void {
  hostState.identityDraft = { ...hostState.identityDraft, [fieldKey]: updatedValue };
  hostState.identityOutcome = null;
}

export function selectIdentityAvatar(
  hostState: AgentIdentityEditorHost,
  sourceFile: File,
  configCapability?: ApplicationConfigCapability,
  postSelectionCallback?: () => void,
): void {
  const activeSessionMarker = Symbol("agent-avatar-selection");
  ACTIVE_SELECTION_TRACKER.set(hostState, activeSessionMarker);

  if (!uploadsEnabled(configCapability)) {
    hostState.identityOutcome = Promise.resolve({ error: uploadsDisabledMessage() });
    return;
  }

  const deferredSettlement = Promise.withResolvers<AgentIdentityOutcome>();
  hostState.identityOutcome = deferredSettlement.promise;

  const settleSelectionOutcome = (rejectionDiagnostic?: string) => {
    const isOwnerSessionCurrent = ACTIVE_SELECTION_TRACKER.get(hostState) === activeSessionMarker;
    const resolvedPayload = rejectionDiagnostic && isOwnerSessionCurrent
      ? { error: rejectionDiagnostic }
      : null;
    if (resolvedPayload) {
      hostState.identityOutcome = deferredSettlement.promise;
    }
    deferredSettlement.resolve(resolvedPayload);
  };

  void fileToAvatarDataUrl(sourceFile, configCapability)
    .then((conversionResult) => {
      if (ACTIVE_SELECTION_TRACKER.get(hostState) !== activeSessionMarker) {
        settleSelectionOutcome();
        return;
      }
      if (!uploadsEnabled(configCapability)) {
        settleSelectionOutcome(uploadsDisabledMessage());
        return;
      }
      if (conversionResult.ok) {
        setIdentityAvatar(hostState, conversionResult.dataUrl, configCapability);
        postSelectionCallback?.();
        settleSelectionOutcome();
      } else {
        settleSelectionOutcome(t(REJECTION_TRANSLATION_MAP[conversionResult.reason]));
      }
    })
    .catch((caughtError: unknown) => settleSelectionOutcome(formatUiError(caughtError)));
}

export function setIdentityAvatar(
  hostState: AgentIdentityEditorHost,
  encodedDataUrl: string,
  configCapability?: ApplicationConfigCapability,
): void {
  ACTIVE_SELECTION_TRACKER.delete(hostState);
  assertUploadsEnabled(configCapability);
  hostState.identityDraft = { ...hostState.identityDraft, avatar: encodedDataUrl };
  hostState.identityOutcome = null;
}

export async function saveIdentityDraft(params: SaveIdentityDraftParameters): Promise<void> {
  const {
    host,
    expectedClient,
    agentId,
    agents,
    agentIdentity,
    runtimeConfig,
    config,
    canDispatch,
    isCurrent,
    onSaved,
    onRetry,
  } = params;

  const currentDraftSnapshot = host.identityDraft;
  const sanitizedName = currentDraftSnapshot.name?.trim();
  const sanitizedEmoji = currentDraftSnapshot.emoji?.trim();
  const effectiveAvatar = currentDraftSnapshot.avatar ?? undefined;

  if (identityDraftStatus(currentDraftSnapshot) === "incomplete") {
    return;
  }
  if (!sanitizedName && !sanitizedEmoji && !effectiveAvatar) {
    resetIdentityDraft(host);
    return;
  }

  const saveCompletionDeferred = Promise.withResolvers<AgentIdentityOutcome>();
  let diagnosticFailureNotice: string | undefined;
  let clientChangedDuringMutation = false;

  host.identitySaving = true;
  host.identityOutcome = saveCompletionDeferred.promise;

  try {
    if (effectiveAvatar) {
      assertUploadsEnabled(config);
    }

    const mutationExecution = await runtimeConfig.runExternalMutation(
      (activeClient) => {
        if (activeClient !== expectedClient) {
          clientChangedDuringMutation = true;
          throw new Error(t("agents.identity.updateContextChanged"));
        }
        if (effectiveAvatar) {
          assertUploadsEnabled(config);
        }
        return updateAgentIdentity(activeClient, {
          agentId,
          name: sanitizedName,
          emoji: sanitizedEmoji,
          avatar: effectiveAvatar,
        });
      },
      {
        canDispatch,
        dispatchError: "Access changed before the agent identity update started.",
        saveStatus: {
          retry: onRetry,
          discard: () => resetIdentityDraft(host),
        },
      },
    );

    if (!mutationExecution.ok) {
      if (clientChangedDuringMutation || !mutationExecution.reported) {
        throw new Error(mutationExecution.error);
      }
      return;
    }

    const refreshDiscrepancies = mutationExecution.refresh.ok
      ? []
      : [mutationExecution.refresh.error];

    agentIdentity.invalidate([agentId]);
    const synchronizers = [
      { task: () => agents.refreshList(), label: "agent list" },
      { task: () => agentIdentity.ensure([agentId]), label: "identity" },
    ] as const;

    for (const synchronizer of synchronizers) {
      try {
        await synchronizer.task();
      } catch (synchronizerError) {
        refreshDiscrepancies.push(
          `Agent identity was saved, but the ${synchronizer.label} refresh failed: ${formatUiError(synchronizerError)}`,
        );
      }
    }

    if (isCurrent()) {
      host.identityDraft = {
        name: host.identityDraft.name === currentDraftSnapshot.name ? null : host.identityDraft.name,
        emoji: host.identityDraft.emoji === currentDraftSnapshot.emoji ? null : host.identityDraft.emoji,
        avatar: host.identityDraft.avatar === currentDraftSnapshot.avatar ? null : host.identityDraft.avatar,
      };
      onSaved();
      diagnosticFailureNotice = refreshDiscrepancies.length > 0 ? refreshDiscrepancies.join(" ") : undefined;
    }
  } catch (caughtExecutionError) {
    if (isCurrent()) {
      diagnosticFailureNotice = formatUiError(caughtExecutionError);
    }
  } finally {
    if (isCurrent()) {
      host.identitySaving = false;
      if (diagnosticFailureNotice) {
        host.identityOutcome = saveCompletionDeferred.promise;
      }
    }
    saveCompletionDeferred.resolve(
      diagnosticFailureNotice ? { error: diagnosticFailureNotice } : null,
    );
  }
}
