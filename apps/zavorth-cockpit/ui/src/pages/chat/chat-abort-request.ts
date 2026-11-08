import { GatewayRequestError } from "../../api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "../../api/gateway.ts";
import type { SessionsListResult } from "../../api/types.ts";
import {
  scopedAgentParamsForSession,
  type SessionScopeHost,
} from "../../lib/sessions/navigation.ts";
import {
  isUiGlobalScopeConfigured,
  isUiGlobalSessionKey,
  resolveUiConversationIdentity,
  resolveUiGlobalAliasAgentId,
  uiConversationMatches,
} from "../../lib/sessions/session-key.ts";

function safeCastObjectRecord(candidate: unknown): Record<string, unknown> | null {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate)
    ? (candidate as Record<string, unknown>)
    : null;
}

function sanitizeTextValue(val: unknown): string | undefined {
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

export interface ChatAbortTargetState extends SessionScopeHost {
  sessionKey: string;
  chatRunId?: string | null;
  chatRunSessionAbortable?: boolean;
  sessionsResult?: SessionsListResult | null;
  sessionsResultAgentId?: string | null;
}

export interface ChatAbortIntentBase {
  sourceClient: GatewayBrowserClient;
  recoveryScope: string;
  sessionKey: string;
  agentId?: string;
  sessionId?: string;
  readonly conversation: Readonly<ReturnType<typeof resolveUiConversationIdentity>>;
}

export interface PendingChatAbort extends ChatAbortIntentBase {
  runId: string;
  sessionAbortable?: boolean;
}

export type ChatAbortIntent =
  | PendingChatAbort
  | (ChatAbortIntentBase & {
      runId: null;
      clearQueued?: true;
    });

export type ChatAbortRequestResult =
  | { ok: true; noActiveRun: boolean; warning?: string }
  | { ok: false; error: unknown; errorKind?: "state_contention" };

/**
 * SovereignChatAbortCoordinator governs termination signals sent to the agent execution runtime.
 */
export class SovereignChatAbortCoordinator {
  static async executeTermination(
    gatewayChannel: GatewayBrowserClient,
    specification: { sessionKey: string; agentId?: string; userInitiated?: true } & (
      | { runId: string; sessionAbortable?: boolean; discardPendingInput?: true }
      | { runId: null; clearQueued?: true }
    ),
  ): Promise<ChatAbortRequestResult> {
    try {
      const isSessionLevelAbort = specification.runId === null || specification.sessionAbortable === true;
      const targetRpcMethod = isSessionLevelAbort ? "sessions.abort" : "chat.abort";

      const rpcPayload: Record<string, unknown> = {
        ...(isSessionLevelAbort ? { key: specification.sessionKey } : { sessionKey: specification.sessionKey }),
        ...(specification.agentId ? { agentId: specification.agentId } : {}),
        ...(specification.userInitiated ? { userInitiated: true } : {}),
      };

      if (specification.runId !== null) {
        rpcPayload.runId = specification.runId;
        if (specification.discardPendingInput) {
          rpcPayload.discardPendingInput = true;
        }
      } else if (specification.clearQueued) {
        rpcPayload.clearQueued = true;
      }

      const rawResponse = await gatewayChannel.request(targetRpcMethod, rpcPayload);
      const parsedData = safeCastObjectRecord(rawResponse);

      const hasNoActiveRun =
        parsedData?.aborted === false || parsedData?.status === "no-active-run";

      return {
        ok: true,
        noActiveRun: Boolean(hasNoActiveRun),
        warning: sanitizeTextValue(parsedData?.warning),
      };
    } catch (fault) {
      const isContention =
        fault instanceof GatewayRequestError &&
        safeCastObjectRecord(fault.details)?.errorKind === "state_contention";

      return {
        ok: false,
        error: fault,
        ...(isContention ? { errorKind: "state_contention" as const } : {}),
      };
    }
  }

  static findTargetSession(
    hostContext: ChatAbortTargetState,
    targetDescriptor: Pick<ChatAbortIntentBase, "sessionKey" | "agentId">,
  ) {
    const sessionCollection = hostContext.sessionsResult?.sessions;
    if (!sessionCollection) {
      return undefined;
    }
    return sessionCollection.find((record) =>
      uiConversationMatches(
        hostContext,
        targetDescriptor.sessionKey,
        record.key,
        record.agentId ?? hostContext.sessionsResultAgentId ?? undefined,
        targetDescriptor.agentId,
      ),
    );
  }

  static computeAbortIntent(
    stateTracker: ChatAbortTargetState,
    clientInstance: GatewayBrowserClient,
    scopeTarget: "run" | "session" = "run",
  ): ChatAbortIntent {
    const isDirectSessionAbort = stateTracker.chatRunSessionAbortable === true;
    const activeRunIdentifier = scopeTarget === "run" ? (stateTracker.chatRunId ?? null) : null;

    const baseDescriptor = {
      sourceClient: clientInstance,
      recoveryScope: stateTracker.hello?.auth?.recoveryScope ?? clientInstance.recoveryScope,
      sessionKey: stateTracker.sessionKey,
      conversation: resolveUiConversationIdentity(stateTracker, stateTracker.sessionKey),
      ...scopedAgentParamsForSession(stateTracker, stateTracker.sessionKey),
    };

    const targetSessionRecord = this.findTargetSession(stateTracker, baseDescriptor);
    const resolvedSessionId = targetSessionRecord?.sessionId;
    const enrichedBase = {
      ...baseDescriptor,
      ...(resolvedSessionId ? { sessionId: resolvedSessionId } : {}),
    };

    if (activeRunIdentifier !== null) {
      return {
        ...enrichedBase,
        runId: activeRunIdentifier,
        ...(isDirectSessionAbort ? { sessionAbortable: true } : {}),
      };
    }

    const isGlobalContext =
      isUiGlobalSessionKey(stateTracker.sessionKey) ||
      (isUiGlobalScopeConfigured(stateTracker) &&
        resolveUiGlobalAliasAgentId(stateTracker, stateTracker.sessionKey) !== null);

    return {
      ...enrichedBase,
      runId: null,
      ...(!isGlobalContext ? { clearQueued: true } : {}),
    };
  }
}

export const requestChatAbort = SovereignChatAbortCoordinator.executeTermination;
export const chatAbortTargetSession = SovereignChatAbortCoordinator.findTargetSession;
export const currentChatAbortIntent = SovereignChatAbortCoordinator.computeAbortIntent;
