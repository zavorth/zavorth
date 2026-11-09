import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../app/context.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { createTimeout } from "../../../lib/reactive/timers.ts";
import type { RetainedIdentitySave } from "../../../pages/agents/selection-drafts.ts";
import type {
  AgentIdentityEditorHost,
  GeneratedAvatar,
} from "./AgentIdentityContracts.ts";
import {
  identityDraftStatus,
  saveIdentityDraft,
  selectIdentityAvatar,
  setIdentityAvatar,
  setIdentityDraftField,
} from "./AgentIdentityActionsService.ts";

type IdentityOwnersSubset = Pick<ApplicationContext, "agents" | "agentIdentity">;

export type AgentIdentityEditorStateHost = AgentIdentityEditorHost & {
  client: GatewayBrowserClient | null;
  agentsSelectedId: string | null;
  requestGeneration: number;
};

export type AgentIdentityEditorOptions = {
  snapshot: () => ApplicationGatewaySnapshot | null;
  saves: () => Map<string, RetainedIdentitySave>;
  canCall: (rpcMethod: string) => boolean;
  isCurrent: (
    client: GatewayBrowserClient,
    generationIndex: number,
    agentId: string,
    owners: Partial<IdentityOwnersSubset>,
  ) => boolean;
  onSaved: (agents: ApplicationContext["agents"]) => void;
};

const DEFAULT_AUTOSAVE_DEBOUNCE_MS = 550;

export function createAgentIdentityEditor(
  appContext: IdentityOwnersSubset & Pick<ApplicationContext, "config" | "runtimeConfig">,
  hostSessionState: AgentIdentityEditorStateHost,
  coordinationOptions: AgentIdentityEditorOptions,
) {
  const debouncedAutoSaveTimer = createTimeout(
    () => void executeSaveLifecycle(),
    DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  );

  function scheduleAutoSave(delayMilliseconds = DEFAULT_AUTOSAVE_DEBOUNCE_MS): void {
    debouncedAutoSaveTimer.cancel();
    if (identityDraftStatus(hostSessionState.identityDraft) === "ready") {
      debouncedAutoSaveTimer.schedule(delayMilliseconds);
    }
  }

  async function executeSaveLifecycle(): Promise<void> {
    const activeGatewayClient = hostSessionState.client;
    const currentTargetAgent = hostSessionState.agentsSelectedId;

    if (!activeGatewayClient || !currentTargetAgent || !coordinationOptions.canCall("agents.update")) {
      return;
    }

    const currentPendingSave = coordinationOptions.saves().get(currentTargetAgent);
    if (
      currentPendingSave?.client === activeGatewayClient &&
      currentPendingSave.snapshot === coordinationOptions.snapshot()
    ) {
      await currentPendingSave.promise;
      if (
        hostSessionState.client === activeGatewayClient &&
        hostSessionState.agentsSelectedId === currentTargetAgent
      ) {
        scheduleAutoSave(0);
      }
      return;
    }

    if (hostSessionState.identitySaving) {
      return;
    }

    const activeGeneration = hostSessionState.requestGeneration;
    const { agents, agentIdentity } = appContext;
    const isSaveTargetStillActive = () =>
      coordinationOptions.isCurrent(activeGatewayClient, activeGeneration, currentTargetAgent, {
        agents,
        agentIdentity,
      });

    const initialDraftSnapshot = hostSessionState.identityDraft;
    const persistencePromise = saveIdentityDraft({
      host: hostSessionState,
      config: appContext.config,
      expectedClient: activeGatewayClient,
      agentId: currentTargetAgent,
      agents,
      agentIdentity,
      runtimeConfig: appContext.runtimeConfig,
      canDispatch: () => coordinationOptions.canCall("agents.update") && isSaveTargetStillActive(),
      isCurrent: isSaveTargetStillActive,
      onSaved: () => coordinationOptions.onSaved(agents),
      onRetry: executeSaveLifecycle,
    });

    coordinationOptions.saves().set(currentTargetAgent, {
      client: activeGatewayClient,
      snapshot: coordinationOptions.snapshot(),
      promise: persistencePromise,
    });

    try {
      await persistencePromise;
    } finally {
      if (coordinationOptions.saves().get(currentTargetAgent)?.promise === persistencePromise) {
        coordinationOptions.saves().delete(currentTargetAgent);
      }
    }

    if (isSaveTargetStillActive() && hostSessionState.identityDraft !== initialDraftSnapshot) {
      scheduleAutoSave(0);
    }
  }

  return {
    cancel: debouncedAutoSaveTimer.cancel,
    schedule: scheduleAutoSave,
    forAgent(targetAgentId: string | null) {
      const isModificationAuthorized = () =>
        targetAgentId === hostSessionState.agentsSelectedId &&
        coordinationOptions.canCall("agents.update");

      return {
        onIdentityFieldChange: (field: "name" | "emoji", nextValue: string) => {
          if (isModificationAuthorized()) {
            setIdentityDraftField(hostSessionState, field, nextValue);
            scheduleAutoSave();
          }
        },
        onIdentityAvatarSelect: (uploadedFile: File) => {
          if (isModificationAuthorized()) {
            selectIdentityAvatar(hostSessionState, uploadedFile, appContext.config, () =>
              scheduleAutoSave(0),
            );
          }
        },
        onIdentityAvatarSet: (avatarDataUrl: string) => {
          if (isModificationAuthorized()) {
            setIdentityAvatar(hostSessionState, avatarDataUrl, appContext.config);
            scheduleAutoSave(0);
          }
        },
        onIdentityAvatarGenerate: async (generationPrompt: string): Promise<GeneratedAvatar> => {
          const client = hostSessionState.client;
          const generation = hostSessionState.requestGeneration;
          if (
            !client ||
            !targetAgentId ||
            !isModificationAuthorized() ||
            !coordinationOptions.canCall("agents.avatar.generate")
          ) {
            throw new Error(t("agents.identity.avatarPermission"));
          }
          const generatedResult = await client.request<GeneratedAvatar>(
            "agents.avatar.generate",
            { agentId: targetAgentId, prompt: generationPrompt },
            { timeoutMs: 100_000 },
          );
          if (!coordinationOptions.isCurrent(client, generation, targetAgentId, {})) {
            throw new Error(t("agents.identity.avatarContextChanged"));
          }
          return generatedResult;
        },
        onIdentitySave: () => scheduleAutoSave(0),
      };
    },
  };
}
