import { GatewayRequestError } from "../../../api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { SessionsListResult } from "../../../api/types.ts";
import {
  scopedAgentParamsForSession,
  type SessionScopeHost,
} from "../../../lib/sessions/navigation.ts";
import {
  isUiGlobalScopeConfigured,
  isUiGlobalSessionKey,
  resolveUiConversationIdentity,
  resolveUiGlobalAliasAgentId,
  uiConversationMatches,
} from "../../../lib/sessions/session-key.ts";

function safeCastDictionary(candidate: unknown): Record<string, unknown> | null {
  return typeof candidate === "object" && candidate !== null && !Array.isArray(candidate)
    ? (candidate as Record<string, unknown>)
    : null;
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
 * Domain Service governing the safe termination and state recovery of executing runs.
 */
export class ChatAbortExecutionService {
  static async abortExecution(
    channel: GatewayBrowserClient,
    spec: { sessionKey: string; agentId?: string; userInitiated?: true } & (
      | { runId: string; sessionAbortable?: boolean; discardPendingInput?: true }
      | { runId: null; clearQueued?: true }
    ),
  ): Promise<ChatAbortRequestResult> {
    try {
      const isSessionScope = spec.runId === null || spec.sessionAbortable === true;
      const targetMethod = isSessionScope ? "sessions.abort" : "chat.abort";

      const payload: Record<string, unknown> = {
        ...(isSessionScope ? { key: spec.sessionKey } : { sessionKey: spec.sessionKey }),
        ...(spec.agentId ? { agentId: spec.agentId } : {}),
        ...(spec.userInitiated ? { userInitiated: true } : {}),
      };

      if (spec.runId !== null) {
        payload.runId = spec.runId;
        if (spec.discardPendingInput) {
          payload.discardPendingInput = true;
        }
      } else if (spec.clearQueued) {
        payload.clearQueued = true;
      }

      const response = await channel.request(targetMethod, payload);
      const parsed = safeCastDictionary(response);

      return {
        ok: true,
        noActiveRun: Boolean(parsed?.aborted === false || parsed?.status === "no-active-run"),
        warning: typeof parsed?.warning === "string" ? parsed.warning.trim() : undefined,
      };
    } catch (err) {
      const isContention =
        err instanceof GatewayRequestError &&
        safeCastDictionary(err.details)?.errorKind === "state_contention";

      return {
        ok: false,
        error: err,
        ...(isContention ? { errorKind: "state_contention" as const } : {}),
      };
    }
  }

  static matchTargetSession(
    host: ChatAbortTargetState,
    target: Pick<ChatAbortIntentBase, "sessionKey" | "agentId">,
  ) {
    return host.sessionsResult?.sessions.find((row) =>
      uiConversationMatches(
        host,
        target.sessionKey,
        row.key,
        row.agentId ?? host.sessionsResultAgentId ?? undefined,
        target.agentId,
      ),
    );
  }

  static createAbortIntent(
    state: ChatAbortTargetState,
    client: GatewayBrowserClient,
    scope: "run" | "session" = "run",
  ): ChatAbortIntent {
    const isDirectSession = state.chatRunSessionAbortable === true;
    const runId = scope === "run" ? (state.chatRunId ?? null) : null;

    const base = {
      sourceClient: client,
      recoveryScope: state.hello?.auth?.recoveryScope ?? client.recoveryScope,
      sessionKey: state.sessionKey,
      conversation: resolveUiConversationIdentity(state, state.sessionKey),
      ...scopedAgentParamsForSession(state, state.sessionKey),
    };

    const targetRow = this.matchTargetSession(state, base);
    const sessionId = targetRow?.sessionId;
    const enriched = { ...base, ...(sessionId ? { sessionId } : {}) };

    if (runId !== null) {
      return {
        ...enriched,
        runId,
        ...(isDirectSession ? { sessionAbortable: true } : {}),
      };
    }

    const isGlobal =
      isUiGlobalSessionKey(state.sessionKey) ||
      (isUiGlobalScopeConfigured(state) &&
        resolveUiGlobalAliasAgentId(state, state.sessionKey) !== null);

    return {
      ...enriched,
      runId: null,
      ...(!isGlobal ? { clearQueued: true } : {}),
    };
  }
}
