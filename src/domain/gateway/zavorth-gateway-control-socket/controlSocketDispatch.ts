
import { normalizeGatewayControlReplayMode } from './controlSocketProtocol.js';
import { logger } from '../../../logger.js';
import type {
  GatewayCallerAuthContext,
  GatewayCodexControlHandlerLike,
  GatewayConnectionState,
  GatewayControlReplayMode,
  GatewayControlSocketDeps,
  GatewayControlSocketRequest,
  GatewayControlSocketSendError,
  GatewayControlSocketSendResponse,
} from './controlSocketTypes.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import { InterjectionQueue } from '../../execution/infrastructure/agent/InterjectionQueue.js';
import type {
  SessionSteerAction,
  SessionSteerInput,
  SessionSteerResult,
} from '../../shared/ports/executionPorts.js';
import type { ZavorthGatewayRuntimeSnapshot } from '../application/ZavorthGatewayRuntimeService.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { DesktopSessionResumeCompactionService } from '../../surface/infrastructure/adapters/desktop-bridge/DesktopSessionResumeCompactionService.js';
import { DesktopConfigBridgeService } from '../../surface/infrastructure/adapters/desktop-bridge/DesktopConfigBridgeService.js';
import { resolveGatewayAgentDirectory } from '../application/GatewayAgentDirectoryService.js';
import { resolveGatewaySessionGroupCatalog } from '../application/GatewaySessionGroupCatalogService.js';
import { resolveGatewayRoomTranscriptService } from '../application/GatewayRoomTranscriptService.js';
import { resolveGatewayRoomHandoffService } from '../application/GatewayRoomHandoffService.js';
import { resolveGatewayRoomGroupManageService } from '../application/GatewayRoomGroupManageService.js';
import { GatewayRoomContentRoutingService } from '../application/GatewayRoomContentRoutingService.js';
import { GatewayRoomGroupManageTool } from '../application/GatewayRoomGroupManageTool.js';
import { ZavorthLlmRuntimeService } from '../../providers/application/services/ZavorthLlmRuntimeService.js';
import type { GatewayRoomMember, GatewayRoomRoutingPolicy } from '../application/GatewayRoomRoutingService.js';
import { handleCronManage } from './controlSocketCronManage.js';
import { GatewayMcpControlHandler } from './controlSocketMcpManage.js';
import { GatewayOAuthControlHandler } from './controlSocketOAuthManage.js';
import { GatewayOpsControlHandler } from './controlSocketOpsManage.js';
import { GatewayCockpitControlHandler } from './controlSocketCockpitManage.js';
import { handlePersonasMethod, isPersonasMethod } from './controlSocketPersonasDispatch.js';
import { GatewayRoomSendError, handleRoomSend } from './controlSocketRoom.js';
import { attachmentFingerprint, enrichDispatchParamsWithUploads } from './controlSocketAttachments.js';
import {
  resolveConversationAuthContext,
  resolveConversationService,
} from './controlSocketConversationSupport.js';
import { handleConversationRpc } from './controlSocketConversations.js';

export { parseApprovedConversationAction } from './controlSocketConversationActions.js';
export type { ApprovedConversationAction } from './controlSocketConversationActions.js';
import { GatewayConversationError } from '../application/GatewayConversationService.js';
import type {
  ClientId,
} from '../../../../packages/gateway-client-core/src/protocol.js';
import {
  STUDIO_CANVAS_DOCUMENT_MAX_CHARS,
  STUDIO_CANVAS_PROMPT_MAX_CHARS,
} from '../../../contracts/design/StudioCanvasContract.js';

function parseGatewayControlSocketRequest(rawMessage: string): GatewayControlSocketRequest {
  return JSON.parse(rawMessage);
}

function readCanvasSessionId(params: Record<string, unknown>): string | null {
  if (typeof params.sessionId !== 'string') return null;
  const sessionId = params.sessionId.trim();
  return sessionId.length > 0 && sessionId.length <= 256 ? sessionId : null;
}

function getRequestParams(request: GatewayControlSocketRequest): Record<string, unknown> {
  return request.params && typeof request.params === 'object'
    ? request.params
    : {};
}

function getTargetSessionId(params: Record<string, unknown>, state: GatewayConnectionState): string {
  return String(params.sessionId || '').trim() || state.sessionId;
}

/**
 * The routing policy of a room as it arrives on the wire. An unknown value is
 * passed through on purpose: the catalog rejects it with a clear message
 * instead of the gateway quietly normalizing it to a policy nobody asked for.
 */
function readRoutingPolicy(value: unknown): GatewayRoomRoutingPolicy | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string') {
    return value as GatewayRoomRoutingPolicy;
  }
  throw new Error('routing must be one of everyone, lead or auto.');
}

function readRoomMembers(value: unknown): readonly GatewayRoomMember[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error('members must be an array.');
  }
  return value.map((entry) => {
    if (typeof entry === 'string') {
      return { sessionId: entry };
    }
    if (entry && typeof entry === 'object' && 'sessionId' in entry) {
      const record = entry as { sessionId?: unknown; name?: unknown; role?: unknown; agentId?: unknown };
      return {
        sessionId: String(record.sessionId ?? ''),
        ...(typeof record.name === 'string' ? { name: record.name } : {}),
        ...(typeof record.role === 'string' ? { role: record.role } : {}),
        ...(typeof record.agentId === 'string' ? { agentId: record.agentId } : {}),
      };
    }
    throw new Error('Each room member must be a string or an object with sessionId.');
  });
}

/**
 * A session id on the wire. Absent keeps the current value, a string sets it
 * and null clears it. The distinction matters: clearing the leader of a `lead`
 * room has to be rejected, not silently ignored.
 */
function readOptionalSessionId(value: unknown, field: string): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === 'string') {
    return value;
  }
  throw new Error(`${field} must be a session id string or null.`);
}

const ACTIVE_STEER_STATUSES = new Set([
  'running',
  'streaming',
  'tool-running',
  'awaiting-approval',
  'queued',
  'pending',
  'active',
  'in_progress',
]);

/** Content-based router for the `auto` policy without mentions. Created once
 * per module load; the LLM service reads the provider control plane on demand. */
const roomContentRouter = new GatewayRoomContentRoutingService(new ZavorthLlmRuntimeService());

/** Handoff service for bot-to-bot transfers. */
const roomHandoffService = resolveGatewayRoomHandoffService();

/** Room group manage service. */
const roomGroupManageService = resolveGatewayRoomGroupManageService();

/** Tool for agent-driven room management (group_manage tool). */
const roomGroupManageTool = new GatewayRoomGroupManageTool({
  execute: async (op, params) => {
    switch (op) {
      case 'create': {
        const catalog = resolveGatewaySessionGroupCatalog();
        return catalog.create({
          name: String(params.name || ''),
          sessionIds: Array.isArray(params.sessionIds)
            ? params.sessionIds.map((v) => String(v))
            : [],
          leaderSessionId: typeof params.leaderSessionId === 'string' ? params.leaderSessionId : null,
          routing: readRoutingPolicy(params.routing) ?? 'everyone',
        }) as Record<string, unknown>;
      }
      case 'invite': {
        const catalog = resolveGatewaySessionGroupCatalog();
        const groupId = String(params.groupId || '');
        const group = catalog.find(groupId);
        if (!group) {
          throw new Error(`Unknown session group: ${groupId}`);
        }
        const memberId = String(params.memberId || '');
        if (!memberId) {
          throw new Error('group_manage invite requires memberId.');
        }
        const existing = group.sessionIds.includes(memberId);
        if (existing) {
          return { ...group, ok: true, note: 'member already in group' };
        }
        return catalog.update(groupId, {
          sessionIds: [...group.sessionIds, memberId],
        }) as Record<string, unknown>;
      }
      case 'set_leader': {
        const catalog = resolveGatewaySessionGroupCatalog();
        const groupId = String(params.groupId || '');
        return catalog.update(groupId, {
          leaderSessionId: typeof params.leaderSessionId === 'string' ? params.leaderSessionId : null,
        }) as Record<string, unknown>;
      }
      case 'set_policy': {
        const catalog = resolveGatewaySessionGroupCatalog();
        const groupId = String(params.groupId || '');
        return catalog.update(groupId, {
          routing: params.routing as 'everyone' | 'lead' | 'auto',
        }) as Record<string, unknown>;
      }
      case 'send': {
        const outcome = await handleRoomSend({
          params: {
            groupId: String(params.groupId || ''),
            message: String(params.message || ''),
            sessionId: params.sessionId,
            platform: 'web',
          },
          catalog: resolveGatewaySessionGroupCatalog(),
          transcript: resolveGatewayRoomTranscriptService(),
          processChatSend: (body: Record<string, unknown>) => {
            // This is called from within the gateway context; we delegate to
            // the caller's processChatSend via a closure captured below.
            throw new Error('processChatSend must be provided via context');
          },
          subscribeRealtime: undefined,
          contentRouter: roomContentRouter,
          handoffService: roomHandoffService,
          sendEvent: undefined,
        });
        return outcome as Record<string, unknown>;
      }
      default:
        throw new Error(`Unknown group_manage op: ${op}`);
    }
  },
});

interface GatewaySteerTarget {
  steer(input: {
    action?: SessionSteerAction;
    runId?: string | null;
    sessionId?: string | null;
    text: string;
    source?: string | null;
    steeringId?: string | null;
    queueItemId?: string | null;
    replaceTargetId?: string | null;
    metadata?: Record<string, unknown>;
  }): {
    ok: boolean;
    run?: { id?: string } | null;
    steering?: { id?: string } | null;
    error?: string | null;
  };
}

type SteerCapableControlSocketDeps = GatewayControlSocketDeps & {
  steerSession?: (input: SessionSteerInput) => Promise<SessionSteerResult> | SessionSteerResult;
  agentGateway?: GatewaySteerTarget | null;
  getAgentGateway?: () => GatewaySteerTarget | null | undefined;
};

interface CanonicalSteerSnapshot {
  agentRuntime?: {
    activeRun?: { id?: string; status?: string } | null;
  } | null;
  session?: {
    tasks?: Array<{ id?: string; status?: string }> | null;
  } | null;
}

function parseSteerAction(rawAction: unknown): SessionSteerAction | null {
  if (rawAction === undefined || rawAction === null || String(rawAction).trim() === '') {
    return 'add';
  }
  const normalized = String(rawAction).trim().toLowerCase();
  if (normalized === 'add' || normalized === 'cancel' || normalized === 'replace') {
    return normalized;
  }
  return null;
}

function parseSessionSteerInput(
  params: Record<string, unknown>,
  targetSessionId: string,
):
  | { ok: true; value: SessionSteerInput }
  | { ok: false; code: string; message: string } {
  const action = parseSteerAction(params.action);
  if (!action) {
    return {
      ok: false,
      code: 'invalid_params',
      message: 'agent.steer action must be add, replace, or cancel.',
    };
  }

  const rawText = String(
    params.text ?? params.prompt ?? params.message ?? params.directive ?? params.instruction ?? '',
  ).trim();
  const steeringId = String(params.steeringId ?? params.steering_id ?? '').trim() || null;
  const queueItemId = String(params.queueItemId ?? params.queue_item_id ?? '').trim() || null;
  const replaceTargetId =
    String(params.replaceTargetId ?? params.replace_target_id ?? '').trim() || null;

  if ((action === 'add' || action === 'replace') && !rawText) {
    return {
      ok: false,
      code: 'invalid_params',
      message: 'agent.steer requires a non-empty text directive.',
    };
  }
  if (action === 'cancel' && !steeringId && !queueItemId) {
    return {
      ok: false,
      code: 'invalid_params',
      message: 'agent.steer cancel requires steeringId or queueItemId.',
    };
  }

  const rawMetadata =
    params.metadata && typeof params.metadata === 'object' && !Array.isArray(params.metadata)
      ? (params.metadata as Record<string, unknown>)
      : undefined;

  return {
    ok: true,
    value: {
      sessionId: targetSessionId,
      runId: String(params.runId ?? params.run_id ?? '').trim() || null,
      text: rawText || 'Cancelled by operator.',
      action,
      source: String(params.source ?? 'control-socket').trim() || 'control-socket',
      steeringId,
      queueItemId,
      replaceTargetId,
      metadata: rawMetadata,
    },
  };
}

function resolveGatewaySteerTarget(deps: SteerCapableControlSocketDeps): GatewaySteerTarget | null {
  if (deps.agentGateway && typeof deps.agentGateway.steer === 'function') {
    return deps.agentGateway;
  }
  const resolvedFromGetter = deps.getAgentGateway?.();
  if (resolvedFromGetter && typeof resolvedFromGetter.steer === 'function') {
    return resolvedFromGetter;
  }
  if (ServiceRegistry.has(ServiceTokens.FoundationAgentGateway)) {
    const registered = ServiceRegistry.get(ServiceTokens.FoundationAgentGateway) as unknown as
      | GatewaySteerTarget
      | undefined;
    if (registered && typeof registered.steer === 'function') {
      return registered;
    }
  }
  return null;
}

async function detectActiveCanonicalRun(
  deps: GatewayControlSocketDeps,
  sessionId: string,
): Promise<{ active: boolean; runId: string | null }> {
  if (typeof deps.buildCanonicalState !== 'function') {
    return { active: false, runId: null };
  }
  const canonical = (await deps.buildCanonicalState(sessionId)) as unknown as
    | CanonicalSteerSnapshot
    | null
    | undefined;
  if (!canonical) {
    return { active: false, runId: null };
  }
  const activeRun = canonical.agentRuntime?.activeRun;
  if (
    activeRun &&
    typeof activeRun.status === 'string' &&
    ACTIVE_STEER_STATUSES.has(activeRun.status.trim().toLowerCase())
  ) {
    return {
      active: true,
      runId: activeRun.id ? String(activeRun.id) : null,
    };
  }
  const activeTask = canonical.session?.tasks?.find(
    (task) =>
      typeof task.status === 'string' &&
      ACTIVE_STEER_STATUSES.has(task.status.trim().toLowerCase()),
  );
  if (activeTask) {
    return {
      active: true,
      runId: activeTask.id ? String(activeTask.id) : null,
    };
  }
  return { active: false, runId: null };
}

function emitSteerSuccess(input: {
  requestId: string | null;
  result: SessionSteerResult;
  sendResponse: GatewayControlSocketSendResponse;
  sendEvent?: (type: string, payload: unknown) => void;
}): void {
  input.sendResponse(input.requestId, input.result);
  input.sendEvent?.('session.steered', {
    sessionId: input.result.sessionId,
    runId: input.result.runId ?? null,
    deliveryMode: input.result.deliveryMode,
    steeringId: input.result.steeringId ?? null,
    queueDepth: input.result.queueDepth,
  });
}

async function handleSessionSteerRequest(input: {
  requestId: string | null;
  params: Record<string, unknown>;
  targetSessionId: string;
  deps: GatewayControlSocketDeps;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
  sendEvent?: (type: string, payload: unknown) => void;
}): Promise<void> {
  const parsed = parseSessionSteerInput(input.params, input.targetSessionId);
  if (parsed.ok === false) {
    input.sendError(input.requestId, parsed.code, parsed.message);
    return;
  }

  const steerInput = parsed.value;
  const steerDeps = input.deps as SteerCapableControlSocketDeps;

  if (typeof steerDeps.steerSession === 'function') {
    const delegated = await steerDeps.steerSession(steerInput);
    if (!delegated.ok || !delegated.steered) {
      input.sendError(
        input.requestId,
        delegated.errorCode ?? 'steer_rejected',
        delegated.reason ?? 'Failed to steer active session.',
      );
      return;
    }
    emitSteerSuccess({
      requestId: input.requestId,
      result: delegated,
      sendResponse: input.sendResponse,
      sendEvent: input.sendEvent,
    });
    return;
  }

  const gateway = resolveGatewaySteerTarget(steerDeps);
  if (gateway) {
    const gatewayResult = gateway.steer({
      action: steerInput.action,
      runId: steerInput.runId,
      sessionId: steerInput.sessionId,
      text: steerInput.text,
      source: steerInput.source,
      steeringId: steerInput.steeringId,
      queueItemId: steerInput.queueItemId,
      replaceTargetId: steerInput.replaceTargetId,
      metadata: steerInput.metadata,
    });
    if (gatewayResult.ok) {
      emitSteerSuccess({
        requestId: input.requestId,
        result: {
          ok: true,
          sessionId: input.targetSessionId,
          runId: gatewayResult.run?.id ?? steerInput.runId ?? null,
          steered: true,
          deliveryMode: 'live-run',
          steeringId: gatewayResult.steering?.id ?? steerInput.steeringId ?? undefined,
        },
        sendResponse: input.sendResponse,
        sendEvent: input.sendEvent,
      });
      return;
    }
    if (gatewayResult.error && gatewayResult.error !== 'active_run_not_found') {
      input.sendError(
        input.requestId,
        gatewayResult.error,
        `Cannot steer session "${input.targetSessionId}": ${gatewayResult.error}.`,
      );
      return;
    }
  }

  const canonical = await detectActiveCanonicalRun(input.deps, input.targetSessionId);
  if (canonical.active) {
    if (steerInput.action === 'cancel') {
      input.sendError(
        input.requestId,
        'steering_not_found',
        'Cancelling queued interjections requires an active managed agent run.',
      );
      return;
    }
    const item = InterjectionQueue.enqueue(
      steerInput.text,
      steerInput.source ?? 'control-socket',
    );
    emitSteerSuccess({
      requestId: input.requestId,
      result: {
        ok: true,
        sessionId: input.targetSessionId,
        runId: canonical.runId ?? steerInput.runId ?? null,
        steered: true,
        deliveryMode: 'interjection-queue',
        steeringId: item.id,
        queueDepth: InterjectionQueue.peekAll().length,
      },
      sendResponse: input.sendResponse,
      sendEvent: input.sendEvent,
    });
    return;
  }

  input.sendError(
    input.requestId,
    'active_run_not_found',
    `No active run or running task found for session "${input.targetSessionId}".`,
  );
}

async function buildRuntimeForSession(
  deps: GatewayControlSocketDeps,
  sessionId: string,
): Promise<ZavorthGatewayRuntimeSnapshot> {
  return deps.buildRuntime({
    sessionId,
    chatId: deps.getChatId(sessionId),
    userId: deps.getUserId(),
  });
}

/**
 * Detects database adapter failures so their raw SQL/schema details never
 * reach the client. Node's node:sqlite exposes ERR_SQLITE_ERROR plus errcode;
 * better-sqlite3-compatible adapters expose SQLITE_* codes or sqlMessage.
 */
function isStorageError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as Record<string, unknown>;
  const code = typeof record.code === 'string' ? record.code : '';
  return code === 'ERR_SQLITE_ERROR'
    || code.startsWith('SQLITE_')
    || typeof record.errcode === 'number'
    || typeof record.sqlMessage === 'string';
}

export async function handleGatewayControlSocketMessage(input: {
  rawMessage: string;
  state: GatewayConnectionState;
  deps: GatewayControlSocketDeps;
  activateSession: (sessionId: string, replayMode: GatewayControlReplayMode) => Promise<void>;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
  /** Broadcasts a host event to every connected client. */
  sendEvent?: (type: string, payload: unknown) => void;
}): Promise<void> {
  let request: GatewayControlSocketRequest;
  try {
    request = parseGatewayControlSocketRequest(input.rawMessage);
  } catch (error: unknown) {input.sendError(null, 'invalid_json', 'Gateway message must be valid JSON.');
    return;
  }

  const method = String(request.method || '').trim();
  const params = getRequestParams(request);
  const requestId = request.id ? String(request.id) : null;
  const targetSessionId = getTargetSessionId(params, input.state);
  const callerContext = input.state.callerContext ?? null;

  if (callerContext?.isDeviceTokenAuth) {
    const scopeError = checkDeviceCallerScope(method, params, callerContext);
    if (scopeError) {
      input.sendError(requestId, 'caller_missing_scope', scopeError);
      return;
    }
  }

  try {
    if (method === 'hello') {
      // The connect-time runtime build already produced this session's control
      // plane; rebuilding the full canonical snapshot on demand made `hello`
      // hang on slow hosts for data that never changed within the connection.
      const controlPlane =
        input.state.controlPlane ??
        (await buildRuntimeForSession(input.deps, input.state.sessionId)).controlPlane;
      input.sendResponse(requestId, {
        sessionId: input.state.sessionId,
        chatId: input.deps.getChatId(input.state.sessionId),
        controlPlane,
      });
      return;
    }

    if (method === 'ping') {
      input.sendResponse(requestId, {
        pong: true,
        sessionId: input.state.sessionId,
        createdAt: new Date().toISOString(),
      });
      return;
    }

    if (method === 'subscribe') {
      const replayMode = normalizeGatewayControlReplayMode(params.replayMode);
      await input.activateSession(targetSessionId, replayMode);
      input.sendResponse(requestId, {
        sessionId: input.state.sessionId,
        chatId: input.deps.getChatId(input.state.sessionId),
        replayMode,
      });
      return;
    }

    if (method === 'session.create') {
      const createReplayMode = params.replayMode !== undefined
        ? normalizeGatewayControlReplayMode(params.replayMode)
        : 'full';
      const payload = await input.deps.spawnSession({
        sessionId: String(params.sessionId || '').trim() || input.state.sessionId,
        message: String(params.message || '').trim() || undefined,
        platform: String(params.platform || '').trim() || 'web',
        replayMode: createReplayMode,
      });
      const newSessionId = String((payload as { sessionId?: string; spawn?: { sessionId?: string } }).sessionId || (payload as { sessionId?: string; spawn?: { sessionId?: string } }).spawn?.sessionId || '').trim();
      if (newSessionId) {
        await input.activateSession(newSessionId, createReplayMode);
      }
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.state') {
      const activate = params.activate === true;
      if (activate && targetSessionId !== input.state.sessionId) {
        await input.activateSession(
          targetSessionId,
          normalizeGatewayControlReplayMode(params.replayMode),
        );
      }
      const payload = await input.deps.buildCanonicalState(targetSessionId);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.list') {
      const payload = await input.deps.buildCanonicalHistory(targetSessionId);
      input.sendResponse(requestId, {
        sessionId: targetSessionId,
        sessions: payload.sessions ?? payload.gatewaySessionTools?.sessions ?? [],
        sessionsSummary: payload.sessionsSummary,
        gatewaySessionTools: payload.gatewaySessionTools,
      });
      return;
    }

    if (method === 'session.patch') {
      const payload = await input.deps.patchSession({
        sessionId: targetSessionId,
        label: typeof params.label === 'string' ? params.label : (params.label === null ? null : undefined),
        workspaceHint: typeof params.workspaceHint === 'string' ? params.workspaceHint : (params.workspaceHint === null ? null : undefined),
        pinned: typeof params.pinned === 'boolean' ? params.pinned : undefined,
        modelProfile: typeof params.modelProfile === 'string' ? params.modelProfile : (params.modelProfile === null ? null : undefined),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'chat.history') {
      const payload = await input.deps.buildCanonicalHistory(targetSessionId);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'chat.send') {
      let dispatchParams: Record<string, unknown>;
      try {
        const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
        dispatchParams = enrichDispatchParamsWithUploads(params, opsHandler);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Invalid attachment upload receipt.',
        );
        return;
      }
      const clientId = typeof params.clientId === 'string' && params.clientId.trim()
        ? (params.clientId.trim() as ClientId)
        : null;
      const runChatSend = () => input.deps.processChatSend({
        ...dispatchParams,
        sessionId: targetSessionId,
        platform: String(params.platform || '').trim() || 'web',
      });
      let payload: Record<string, unknown>;
      if (clientId) {
        const authCtx = resolveConversationAuthContext(input.deps);
        const svc = resolveConversationService(input.deps);
        try {
          const outcome = await svc.executeIdempotent(
            authCtx,
            {
              clientId,
              fingerprint: JSON.stringify({
                method: 'chat.send',
                sessionId: targetSessionId,
                message: params.message ?? params.text ?? params.content ?? params.prompt ?? '',
                attachments: attachmentFingerprint(params.attachments),
              }),
            },
            runChatSend,
          );
          payload = outcome.result;
        } catch (error: unknown) {
          const code = error instanceof GatewayConversationError ? error.code : 'request_failed';
          input.sendError(requestId, code, error instanceof Error ? error.message : 'chat.send failed.');
          return;
        }
      } else {
        payload = await runChatSend();
      }
      const resultSessionId = String(payload.sessionId || '').trim() || targetSessionId;
      if (resultSessionId && resultSessionId !== input.state.sessionId) {
        await input.activateSession(resultSessionId, 'state');
      }
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'approval.list') {
      const payload = await input.deps.listApprovals(targetSessionId, Number(params.limit || 20) || 20);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'approval.resolve') {
      const decision = String(params.decision || '').trim().toLowerCase();
      if (decision !== 'approve' && decision !== 'reject') {
        input.sendError(requestId, 'invalid_params', 'approval.resolve requires decision approve|reject.');
        return;
      }
      const payload = await input.deps.resolveApproval({
        approvalId: String(params.approvalId || '').trim(),
        decision,
        sessionId: targetSessionId,
        scope: String(params.scope || params.mode || '').trim() || null,
        approvalCode: String(params.approvalCode || '').trim() || null,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'artifact.list') {
      const payload = await input.deps.listArtifacts({
        sessionId: targetSessionId,
        toolRunId: String(params.toolRunId || '').trim() || null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'artifact.diff') {
      const toolRunId = String(params.toolRunId || '').trim();
      if (!toolRunId) {
        input.sendError(requestId, 'invalid_params', 'artifact.diff requires toolRunId.');
        return;
      }
      const payload = await input.deps.readArtifactDiff({
        sessionId: targetSessionId,
        toolRunId,
        path: String(params.path || '').trim() || null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'memory.recall.preview') {
      const payload = await input.deps.previewMemoryRecall({
        sessionId: targetSessionId,
        query: String(params.query || params.q || '').trim() || null,
        limit: Number(params.limit || 0) || null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'memory.sources.list') {
      const payload = await input.deps.listMemorySources({
        sessionId: targetSessionId,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.mode.get') {
      const payload = await input.deps.getProductMode();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.mode.set') {
      const mode = String(params.mode || '').trim();
      if (!mode) {
        input.sendError(requestId, 'invalid_params', 'runtime.mode.set requires mode.');
        return;
      }
      const payload = await input.deps.setProductMode({
        mode,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.modeEscalation.get') {
      const payload = await input.deps.getModeEscalation({
        sessionId: targetSessionId,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'runtime.modeEscalation.resolve') {
      const requestIdParam = String(params.requestId || '').trim();
      const decision = String(params.decision || '').trim().toLowerCase();
      if (!requestIdParam || (decision !== 'approve' && decision !== 'reject')) {
        input.sendError(
          requestId,
          'invalid_params',
          'runtime.modeEscalation.resolve requires requestId and decision approve/reject.',
        );
        return;
      }
      const payload = await input.deps.resolveModeEscalation({
        requestId: requestIdParam,
        decision,
        scope: String(params.scope || '').trim() || null,
        requestedBy: String(params.requestedBy || input.deps.getUserId() || '').trim() || 'gateway-ws',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'capability.list') {
      const payload = await input.deps.listCapabilities();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'capability.enable') {
      const capabilityId = String(params.capabilityId || '').trim();
      if (!capabilityId) {
        input.sendError(requestId, 'invalid_params', 'capability.enable requires capabilityId.');
        return;
      }
      const payload = await input.deps.enableCapability({
        capabilityId,
        sessionId: targetSessionId,
        scope: String(params.scope || '').trim() || null,
        reason: String(params.reason || '').trim() || null,
        requestedBy: input.deps.getUserId(),
        sourceSurface: 'gateway-ws',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'capability.disable') {
      const capabilityId = String(params.capabilityId || '').trim();
      if (!capabilityId) {
        input.sendError(requestId, 'invalid_params', 'capability.disable requires capabilityId.');
        return;
      }
      const payload = await input.deps.disableCapability({
        capabilityId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'command.exec') {
      const text = String(params.text || '').trim();
      if (!text.startsWith('/')) {
        input.sendError(requestId, 'invalid_params', 'command.exec requires text starting with a slash command.');
        return;
      }
      if (typeof input.deps.executeSurfaceCommand !== 'function') {
        input.sendError(requestId, 'command_unavailable', 'command.exec is not available on this control socket.');
        return;
      }
      const payload = await input.deps.executeSurfaceCommand({
        text,
        sessionId: targetSessionId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'canvas.document.read') {
      const sessionId = readCanvasSessionId(params);
      if (!sessionId) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.read requires a sessionId of at most 256 characters.');
        return;
      }
      if (typeof input.deps.readCanvasDocument !== 'function') {
        input.sendError(requestId, 'canvas_document_unavailable', 'canvas.document.read is not available on this control socket.');
        return;
      }
      const payload = await input.deps.readCanvasDocument({ sessionId });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'canvas.document.write') {
      const sessionId = readCanvasSessionId(params);
      const content = typeof params.content === 'string' ? params.content : '';
      if (params.language !== undefined && params.language !== null && typeof params.language !== 'string') {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write language must be a string.');
        return;
      }
      const language = typeof params.language === 'string' && params.language.trim()
        ? params.language.trim().toLowerCase()
        : 'html';
      if (!sessionId) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write requires a sessionId of at most 256 characters.');
        return;
      }
      if (language !== 'html') {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write only accepts HTML language.');
        return;
      }
      if (content.trim().length === 0) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.write requires non-empty content.');
        return;
      }
      if (content.length > STUDIO_CANVAS_DOCUMENT_MAX_CHARS) {
        input.sendError(
          requestId,
          'invalid_params',
          `canvas.document.write content exceeds ${STUDIO_CANVAS_DOCUMENT_MAX_CHARS} characters.`,
        );
        return;
      }
      if (typeof input.deps.writeCanvasDocument !== 'function') {
        input.sendError(requestId, 'canvas_document_unavailable', 'canvas.document.write is not available on this control socket.');
        return;
      }
      const payload = await input.deps.writeCanvasDocument({ sessionId, content, language });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'canvas.document.generate') {
      const sessionId = readCanvasSessionId(params);
      if (!sessionId) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate requires a sessionId of at most 256 characters.');
        return;
      }
      const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
      if (prompt.length === 0) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate requires a design brief.');
        return;
      }
      if (prompt.length > STUDIO_CANVAS_PROMPT_MAX_CHARS) {
        input.sendError(
          requestId,
          'invalid_params',
          `canvas.document.generate prompt exceeds ${STUDIO_CANVAS_PROMPT_MAX_CHARS} characters.`,
        );
        return;
      }
      if (params.model !== undefined && params.model !== null && typeof params.model !== 'string') {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate model must be a string.');
        return;
      }
      const model = typeof params.model === 'string' ? params.model.trim() : '';
      if (model.length > 256) {
        input.sendError(requestId, 'invalid_params', 'canvas.document.generate model must be at most 256 characters.');
        return;
      }
      if (typeof input.deps.generateCanvasDocument !== 'function') {
        input.sendError(requestId, 'canvas_generation_unavailable', 'canvas.document.generate is not available on this control socket.');
        return;
      }
      const payload = await input.deps.generateCanvasDocument({
        sessionId,
        prompt,
        ...(model ? { model } : {}),
        onStreamDelta: (chunk) => {
          input.sendEvent?.('canvas.document.chunk', chunk);
        },
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.export') {
      const format = String(params.format || '').trim();
      const title = String(params.title || '').trim();
      if (!format || !title) {
        input.sendError(requestId, 'invalid_params', 'design.export requires a format and a title.');
        return;
      }
      if (typeof input.deps.renderDesignExport !== 'function') {
        input.sendError(requestId, 'design_export_unavailable', 'design.export is not available on this control socket.');
        return;
      }
      const payload = await input.deps.renderDesignExport({
        format,
        title,
        author: typeof params.author === 'string' && params.author ? params.author : null,
        markdownText: typeof params.markdownText === 'string' && params.markdownText ? params.markdownText : null,
        snapshotDataUrl: typeof params.snapshotDataUrl === 'string' && params.snapshotDataUrl ? params.snapshotDataUrl : null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.formats') {
      if (typeof input.deps.listDesignExportFormats !== 'function') {
        input.sendError(requestId, 'design_formats_unavailable', 'design.formats is not available on this control socket.');
        return;
      }
      const payload = await input.deps.listDesignExportFormats();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.connections') {
      if (typeof input.deps.listDesignConnections !== 'function') {
        input.sendError(requestId, 'design_connections_unavailable', 'design.connections is not available on this control socket.');
        return;
      }
      const payload = await input.deps.listDesignConnections();
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.connect') {
      const service = String(params.service || '').trim();
      const token = typeof params.token === 'string' ? params.token : '';
      if (!service || !token) {
        input.sendError(requestId, 'invalid_params', 'design.connect requires a service and a token.');
        return;
      }
      if (typeof input.deps.connectDesignExport !== 'function') {
        input.sendError(requestId, 'design_connect_unavailable', 'design.connect is not available on this control socket.');
        return;
      }
      const payload = await input.deps.connectDesignExport({ service, token });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'design.disconnect') {
      const service = String(params.service || '').trim();
      if (!service) {
        input.sendError(requestId, 'invalid_params', 'design.disconnect requires a service.');
        return;
      }
      if (typeof input.deps.disconnectDesignExport !== 'function') {
        input.sendError(requestId, 'design_connect_unavailable', 'design.disconnect is not available on this control socket.');
        return;
      }
      const payload = await input.deps.disconnectDesignExport({ service });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'selfmod.preview') {
      const mode = String(params.mode || '').trim().toLowerCase() === 'goal' ? 'goal' : 'file';
      const payload = await input.deps.previewSelfmod({
        mode,
        filePath: String(params.filePath || '').trim() || null,
        instruction: String(params.instruction || '').trim() || null,
        goal: String(params.goal || '').trim() || null,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'selfmod.apply') {
      const previewId = String(params.previewId || '').trim();
      if (!previewId) {
        input.sendError(requestId, 'invalid_params', 'selfmod.apply requires previewId.');
        return;
      }
      const payload = await input.deps.applySelfmod({
        previewId,
        sessionId: targetSessionId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'selfmod.rollback') {
      const changeId = String(params.changeId || '').trim();
      if (!changeId) {
        input.sendError(requestId, 'invalid_params', 'selfmod.rollback requires changeId.');
        return;
      }
      const payload = await input.deps.rollbackSelfmod({
        changeId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'gateway.runtime') {
      const payload = await buildRuntimeForSession(input.deps, targetSessionId);
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'chat.abort' || method === 'session.interrupt') {
      const payload = await input.deps.abortChat({
        sessionId: targetSessionId,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.resume') {
      const resumeBridge = new DesktopSessionResumeCompactionService();
      const payload = await resumeBridge.resumeSession({
        sessionId: targetSessionId,
        profile: typeof params.profile === 'string' ? params.profile : null,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'session.compact') {
      const resumeBridge = new DesktopSessionResumeCompactionService();
      const payload = await resumeBridge.compactSession({
        sessionId: targetSessionId,
        targetTokenBudget: Number(params.targetTokenBudget || params.budget) || undefined,
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'prompt.submit') {
      const text = String(params.text || params.prompt || params.message || '').trim();
      const payload = await input.deps.processChatSend({
        ...params,
        message: text,
        text,
        sessionId: targetSessionId,
        platform: 'desktop',
      });
      const resultSessionId = String((payload as { sessionId?: string }).sessionId || '').trim() || targetSessionId;
      if (resultSessionId && resultSessionId !== input.state.sessionId) {
        await input.activateSession(resultSessionId, 'state');
      }
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'agent.steer' || method === 'session.steer') {
      await handleSessionSteerRequest({
        requestId,
        params,
        targetSessionId,
        deps: input.deps,
        sendResponse: input.sendResponse,
        sendError: input.sendError,
        sendEvent: input.sendEvent,
      });
      return;
    }

    if (method === 'approval.respond') {
      const choice = String(params.choice || params.decision || 'once').trim().toLowerCase();
      const isApproval = choice !== 'reject';
      const requestIdParam = String(params.request_id || params.requestId || '').trim();
      const payload = await input.deps.resolveApproval({
        approvalId: requestIdParam,
        decision: isApproval ? 'approve' : 'reject',
        sessionId: targetSessionId,
        scope: choice,
        approvalCode: null,
        requestedBy: input.deps.getUserId(),
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (method === 'config.set') {
      const key = String(params.key || '').trim();
      const value = params.value;
      const configBridge = new DesktopConfigBridgeService();
      const parts = key.split('.');
      const patch: Record<string, unknown> = {};
      let cur: Record<string, unknown> = patch;
      for (let i = 0; i < parts.length - 1; i++) {
        const sub: Record<string, unknown> = {};
        cur[parts[i]] = sub;
        cur = sub;
      }
      cur[parts[parts.length - 1]] = value;
      configBridge.saveConfig(patch);
      input.sendResponse(requestId, { ok: true, key, value });
      return;
    }

    if (method === 'agents.list') {
      const directory = resolveGatewayAgentDirectory();
      input.sendResponse(requestId, { agents: await directory.list() });
      return;
    }

    if (method === 'agents.create') {
      const directory = resolveGatewayAgentDirectory();
      const record = await directory.create({
        name: String(params.name || ''),
        modelProfile: typeof params.modelProfile === 'string' ? params.modelProfile : null,
        role: typeof params.role === 'string' ? params.role : null,
        isolationMode: typeof params.isolationMode === 'string' ? params.isolationMode : null,
      });
      input.sendResponse(requestId, record);
      return;
    }

    if (method === 'agents.update') {
      const directory = resolveGatewayAgentDirectory();
      const record = await directory.update({
        agentId: String(params.agentId || params.id || ''),
        name: typeof params.name === 'string' ? params.name : undefined,
        modelProfile: typeof params.modelProfile === 'string' ? params.modelProfile : undefined,
        role: typeof params.role === 'string' ? params.role : undefined,
        mayAddress: Array.isArray(params.mayAddress) ? params.mayAddress.map((v) => String(v)) : undefined,
        posture:
          params.posture && typeof params.posture === 'object' && !Array.isArray(params.posture)
            ? (params.posture as Record<string, number>)
            : undefined,
      });
      if (!record) {
        input.sendError(
          requestId,
          'invalid_params',
          `Unknown agent: ${String(params.agentId || params.id || '(empty)').trim()}`,
        );
        return;
      }
      input.sendResponse(requestId, record);
      return;
    }

    if (method === 'agents.get') {
      const directory = resolveGatewayAgentDirectory();
      const agentId = String(params.agentId || params.id || '');
      const record = await directory.get(agentId);
      if (!record) {
        input.sendError(
          requestId,
          'not_found',
          `Unknown agent: ${agentId.trim() || '(empty)'}`,
        );
        return;
      }
      input.sendResponse(requestId, record);
      return;
    }

    if (method === 'agents.delete') {
      const directory = resolveGatewayAgentDirectory();
      const agentId = String(params.agentId || params.id || '');
      const deleted = await directory.delete(agentId);
      if (!deleted) {
        input.sendError(
          requestId,
          'not_found',
          `Unknown agent: ${agentId.trim() || '(empty)'}`,
        );
        return;
      }
      input.sendResponse(requestId, { ok: true, agentId });
      return;
    }

    if (method === 'sessions.groups.list') {
      const catalog = resolveGatewaySessionGroupCatalog();
      input.sendResponse(requestId, { groups: catalog.list() });
      return;
    }

    if (method === 'sessions.groups.create') {
      const catalog = resolveGatewaySessionGroupCatalog();
      try {
        const record = catalog.create({
          name: String(params.name || ''),
          sessionIds: Array.isArray(params.sessionIds)
            ? params.sessionIds.map((value: unknown) => String(value || ''))
            : [],
          leaderSessionId: typeof params.leaderSessionId === 'string' ? params.leaderSessionId : null,
          routing: readRoutingPolicy(params.routing),
          members: readRoomMembers(params.members),
        });
        input.sendResponse(requestId, record);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Failed to create the session group.',
        );
      }
      return;
    }

    if (method === 'sessions.groups.update') {
      const catalog = resolveGatewaySessionGroupCatalog();
      try {
        const record = catalog.update(String(params.groupId || params.id || ''), {
          name: typeof params.name === 'string' ? params.name : undefined,
          sessionIds: Array.isArray(params.sessionIds)
            ? params.sessionIds.map((value: unknown) => String(value || ''))
            : undefined,
          leaderSessionId: readOptionalSessionId(params.leaderSessionId, 'leaderSessionId'),
          routing: readRoutingPolicy(params.routing),
          members: readRoomMembers(params.members),
        });
        if (!record) {
          input.sendError(
            requestId,
            'invalid_params',
            `Unknown session group: ${String(params.groupId || params.id || '(empty)').trim()}`,
          );
          return;
        }
        input.sendResponse(requestId, record);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Failed to update the session group.',
        );
      }
      return;
    }

    if (method === 'sessions.groups.delete') {
      const catalog = resolveGatewaySessionGroupCatalog();
      const groupId = String(params.groupId || params.id || '');
      const deleted = catalog.delete(groupId);
      if (!deleted) {
        input.sendError(
          requestId,
          'invalid_params',
          `Unknown session group: ${groupId.trim() || '(empty)'}`,
        );
        return;
      }
      // The room's conversation dies with the room: a transcript that outlives
      // its room is a leak, not a history.
      resolveGatewayRoomTranscriptService().remove(groupId);
      input.sendResponse(requestId, { ok: true, groupId });
      return;
    }

    if (method === 'room.history') {
      try {
        const page = resolveGatewayRoomTranscriptService().read(String(params.groupId || params.id || ''), {
          limit: typeof params.limit === 'number' ? params.limit : undefined,
          before: typeof params.before === 'string' ? params.before : null,
        });
        input.sendResponse(requestId, page);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'invalid_params',
          error instanceof Error ? error.message : 'Failed to read the room history.',
        );
      }
      return;
    }

    if (method === 'room.send') {
      try {
        const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
        const dispatchParams = enrichDispatchParamsWithUploads(params, opsHandler);
        const clientId = typeof params.clientId === 'string' && params.clientId.trim()
          ? (params.clientId.trim() as ClientId)
          : null;
        const runRoomSend = () => handleRoomSend({
          params: dispatchParams,
          catalog: resolveGatewaySessionGroupCatalog(),
          transcript: resolveGatewayRoomTranscriptService(),
          processChatSend: input.deps.processChatSend,
          subscribeRealtime: input.deps.subscribeRealtime,
          contentRouter: input.deps.roomContentRouter ?? roomContentRouter,
          handoffService: roomHandoffService,
          getAgentMayAddress: async (sessionId: string) => {
            const agent = await resolveGatewayAgentDirectory().get(sessionId);
            return agent?.mayAddress ?? [];
          },
          sendEvent: input.sendEvent,
          routing: input.deps.roomRouting,
        });
        if (clientId) {
          const authCtx = resolveConversationAuthContext(input.deps);
          const svc = resolveConversationService(input.deps);
          const outcome = await svc.executeIdempotent(
            authCtx,
            {
              clientId,
              fingerprint: JSON.stringify({
                method: 'room.send',
                groupId: String(params.groupId ?? params.id ?? '').trim(),
                message: params.message ?? params.text ?? params.content ?? params.prompt ?? '',
                attachments: attachmentFingerprint(params.attachments),
              }),
            },
            runRoomSend,
          );
          input.sendResponse(requestId, outcome.result);
          return;
        }
        const outcome = await runRoomSend();
        input.sendResponse(requestId, outcome);
      } catch (error: unknown) {
        const code = error instanceof GatewayRoomSendError || error instanceof GatewayConversationError
          ? error.code
          : 'request_failed';
        input.sendError(
          requestId,
          code,
          error instanceof Error ? error.message : 'Failed to route the room message.',
        );
      }
      return;
    }

    if (method === 'room.manage') {
      try {
        const op = String(params.op || '').trim() as
          | 'create'
          | 'invite'
          | 'set_leader'
          | 'set_policy'
          | 'send';
        if (!op) {
          input.sendError(requestId, 'invalid_params', 'room.manage requires op.');
          return;
        }
        const groupId = String(params.groupId || params.id || '');
        if (!groupId && op !== 'create') {
          input.sendError(requestId, 'invalid_params', 'room.manage requires groupId (except for create).');
          return;
        }
        const actorSessionId = String(params.sessionId || input.state.sessionId || '');
        if (!actorSessionId) {
          input.sendError(requestId, 'invalid_params', 'room.manage requires sessionId.');
          return;
        }

        const rawResult = await roomGroupManageTool.execute({
          op,
          groupId,
          params: params as Record<string, unknown>,
          actorSessionId,
        });
        input.sendResponse(requestId, JSON.parse(rawResult) as Record<string, unknown>);
      } catch (error: unknown) {
        input.sendError(
          requestId,
          'request_failed',
          error instanceof Error ? error.message : 'Failed to execute room.manage operation.',
        );
      }
      return;
    }

    if (
      method.startsWith('conversation.')
      || method.startsWith('category.')
      || method.startsWith('permission.')
      || method.startsWith('space.')
      || method.startsWith('transport.')
      || method.startsWith('invite.')
      || method.startsWith('message.')
      || method.startsWith('thread.')
      || method.startsWith('pin.')
      || method.startsWith('follow.')
      || method.startsWith('mention.')
      || method.startsWith('reaction.')
      || method.startsWith('decision.')
    ) {
      const handled = await handleConversationRpc({
        method,
        params,
        requestId,
        deps: input.deps,
        opsControl: input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent),
        sendResponse: input.sendResponse,
        sendError: input.sendError,
      });
      if (handled) return;
    }

    if (method === 'cron.manage') {
      const payload = await handleCronManage(params, {
        getUserId: () => input.deps.getUserId() || 'gateway:operator',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    if (isPersonasMethod(method)) {
      const payload = await handlePersonasMethod(method, params, {
        personas: input.deps.getPersonasService?.() ?? null,
        forge: input.deps.getForgeService?.() ?? null,
      });
      if (payload.success === false) {
        const code = String(payload.code || 'request_failed');
        const message = String(payload.error || 'Personas request failed.');
        input.sendError(requestId, code, message);
        return;
      }
      input.sendResponse(requestId, payload);
      return;
    }

    // -------------------------------------------------------------------------
    // screen.* — Bot Screen (native desktop parity)
    // -------------------------------------------------------------------------

    if (method === 'screen.status') {
      const sessionId = String(params.sessionId || 'default_tenant').trim();
      const screenService = input.deps.getScreenService?.(sessionId);
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      const status = screenService.status(sessionId);
      input.sendResponse(requestId, status);
      return;
    }

    if (method === 'screen.observe') {
      const sessionId = String(params.sessionId || 'default_tenant').trim();
      const viewerId = String(params.viewerId || `viewer-${Date.now()}`).trim();
      const screenService = input.deps.getScreenService?.(sessionId);
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      const ticket = screenService.mintTicket(viewerId, sessionId);
      input.sendResponse(requestId, { ticket: ticket.ticket, viewerId });
      return;
    }

    if (method === 'screen.thumbnail') {
      const sessionId = String(params.sessionId || 'default_tenant').trim();
      const viewerId = String(params.viewerId || '').trim();
      const screenService = input.deps.getScreenService?.(sessionId);
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      if (!viewerId) {
        input.sendError(requestId, 'invalid_params', 'screen.thumbnail requires viewerId.');
        return;
      }
      const result = await screenService.thumbnail(viewerId, sessionId);
      input.sendResponse(requestId, result);
      return;
    }

    if (method === 'screen.lease.acquire') {
      const viewerId = String(params.viewerId || '').trim();
      const sessionId = params.sessionId ? String(params.sessionId).trim() : undefined;
      const reason = params.reason ? String(params.reason) : undefined;
      const screenService = input.deps.getScreenService?.(sessionId);
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      if (!viewerId) {
        input.sendError(requestId, 'invalid_params', 'screen.lease.acquire requires viewerId.');
        return;
      }
      const result = screenService.acquireHumanControl(viewerId, reason);
      input.sendResponse(requestId, result);
      return;
    }

    if (method === 'screen.lease.release') {
      const viewerId = String(params.viewerId || '').trim();
      const sessionId = params.sessionId ? String(params.sessionId).trim() : undefined;
      const force = params.force === true;
      const screenService = input.deps.getScreenService?.(sessionId);
      if (!screenService) {
        input.sendError(requestId, 'screen_unavailable', 'Bot Screen service not initialized.');
        return;
      }
      if (!viewerId) {
        input.sendError(requestId, 'invalid_params', 'screen.lease.release requires viewerId.');
        return;
      }
      const result = screenService.releaseHumanControl(viewerId, force);
      input.sendResponse(requestId, result);
      return;
    }

    if (method.startsWith('value_hub.')) {
      const { ServiceRegistry } = await import('../../../bootstrap/ServiceRegistry.js');
      const { ServiceTokens } = await import('../../../bootstrap/ServiceTokens.js');
      if (!ServiceRegistry.has(ServiceTokens.ValueHubStore)) {
        input.sendError(requestId, 'value_hub_unavailable', 'Value Hub store is not initialized.');
        return;
      }
      const store = ServiceRegistry.get(ServiceTokens.ValueHubStore);
      if (method === 'value_hub.buckets.list') {
        input.sendResponse(requestId, { buckets: store.listBuckets() });
        return;
      }
      if (method === 'value_hub.buckets.upsert') {
        const bucket = store.upsertBucket(params.bucket ?? params);
        input.sendResponse(requestId, { bucket });
        return;
      }
      if (method === 'value_hub.cards.list') {
        input.sendResponse(requestId, { cards: store.listCards() });
        return;
      }
      if (method === 'value_hub.cards.issue') {
        const cardService = ServiceRegistry.get(ServiceTokens.DisposableVirtualCardService);
        const grant = cardService.issueCard({
          personaId: String(params.personaId || 'default').trim(),
          merchantDomain: String(params.merchantDomain || 'example.com').trim(),
          maxAmount: Number(params.maxAmount || 100),
          currency: String(params.currency || 'BRL').trim(),
          ttlSeconds: params.ttlSeconds ? Number(params.ttlSeconds) : undefined,
        });
        const card = store.saveCard(grant);
        input.sendResponse(requestId, { card });
        return;
      }
      if (method === 'value_hub.cards.burn') {
        const grantId = String(params.grantId || '').trim();
        input.sendResponse(requestId, { burned: store.burnCard(grantId), grantId });
        return;
      }
    }

    if (method.startsWith('mcp.')) {
      const mcpHandler = input.deps.mcpControl ?? resolveDefaultMcpControlHandler(input.sendEvent);
      const outcome = await mcpHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (method.startsWith('oauth.') || method === 'models.auth.status') {
      const oauthHandler = input.deps.oauthControl ?? resolveDefaultOAuthControlHandler(input.sendEvent);
      const outcome = await oauthHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (method.startsWith('upload.') || method.startsWith('mail.') || method.startsWith('voice.')) {
      const opsHandler = input.deps.opsControl ?? resolveDefaultOpsControlHandler(input.sendEvent);
      const outcome = await opsHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (
      method === 'session.rewind'
      || method === 'sessions.rewind'
      || method === 'session.fork'
      || method === 'sessions.fork'
      || method.startsWith('session.branches.')
      || method.startsWith('sessions.branches.')
      || method.startsWith('board.')
      || method.startsWith('device.pair.')
      || method.startsWith('device.token.')
      || method.startsWith('update.')
      || method.startsWith('meeting.')
    ) {
      if (
        method === 'session.rewind'
        || method === 'sessions.rewind'
        || method === 'session.fork'
        || method === 'sessions.fork'
        || method.startsWith('session.branches.')
        || method.startsWith('sessions.branches.')
      ) {
        const sessionToSync = String(params.sessionKey ?? params.sessionId ?? input.state.sessionId ?? '').trim();
        if (sessionToSync) {
          input.deps.syncCockpitTranscript?.(sessionToSync);
        }
      }
      const cockpitHandler = input.deps.cockpitControl ?? resolveDefaultCockpitControlHandler(input.sendEvent);
      const cockpitCaller = callerContext
        ? {
            deviceId: callerContext.deviceId ?? undefined,
            role: callerContext.role,
            scopes: [...callerContext.scopes],
            isDeviceTokenAuth: callerContext.isDeviceTokenAuth,
          }
        : input.deps.cockpitControlCaller;
      const outcome = await cockpitHandler.handle(method, params, cockpitCaller);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    if (method === 'widget.state_changed' || method === 'widget.state_delta') {
      const widgetId = typeof params.widgetId === 'string' ? params.widgetId.trim() : '';
      if (!widgetId) {
        input.sendError(requestId, 'invalid_params', 'widgetId is required for widget state sync.');
        return;
      }
      const rawDelta = Array.isArray(params.delta) ? params.delta : null;
      const rawPatch =
        params.patch && typeof params.patch === 'object' && !Array.isArray(params.patch)
          ? (params.patch as Record<string, unknown>)
          : null;
      const delta =
        rawDelta ??
        (rawPatch
          ? Object.entries(rawPatch).map(([key, value]) => ({
              op: value === undefined ? 'remove' : 'replace',
              path: `/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`,
              ...(value === undefined ? {} : { value }),
            }))
          : []);

      const syncPayload = {
        type: 'STATE_DELTA',
        widgetId,
        sessionId: typeof params.sessionId === 'string' ? params.sessionId : undefined,
        delta,
        state:
          params.state && typeof params.state === 'object' && !Array.isArray(params.state)
            ? (params.state as Record<string, unknown>)
            : undefined,
        origin: 'remote',
        timestamp: Date.now(),
      };

      input.sendEvent?.('widget.state_delta', syncPayload);
      input.sendResponse(requestId, { ok: true, widgetId, appliedOps: delta.length });
      return;
    }

    if (method.startsWith('codex.')) {
      const codexHandler = input.deps.codexControl ?? (await resolveDefaultCodexControlHandler(input.sendEvent));
      if (!codexHandler) {
        input.sendError(requestId, 'codex_unavailable', 'Codex control handler is not available on this gateway.');
        return;
      }
      const outcome = await codexHandler.handle(method, params);
      if ('result' in outcome) {
        input.sendResponse(requestId, outcome.result);
      } else {
        input.sendError(requestId, outcome.code, outcome.message);
      }
      return;
    }

    input.sendError(
      requestId,
      'unknown_method',
      `Method ${method || '(empty)'} does not exist in this gateway yet.`,
    );
  } catch (error: unknown) {
    const err = asErrorLike(error);
    if (isStorageError(error)) {
      input.sendError(
        requestId,
        'request_failed',
        'The gateway could not complete the request.',
      );
      return;
    }
    const message = error instanceof Error ? err.message : 'Failed to run gateway method.';
    input.sendError(
      requestId,
      'request_failed',
      message,
    );
  }
}

let defaultMcpControlHandler: GatewayMcpControlHandler | null = null;
let defaultOAuthControlHandler: GatewayOAuthControlHandler | null = null;
let defaultOpsControlHandler: GatewayOpsControlHandler | null = null;
let defaultCockpitControlHandler: GatewayCockpitControlHandler | null = null;
let defaultCodexControlHandler: GatewayCodexControlHandlerLike | null = null;
const CODEX_CONTROL_MODULE_PATH = './controlSocketCodexManage.js';

function resolveDefaultMcpControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayMcpControlHandler {
  if (!defaultMcpControlHandler) {
    defaultMcpControlHandler = new GatewayMcpControlHandler({ sendEvent });
  }
  return defaultMcpControlHandler;
}

function resolveDefaultOAuthControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayOAuthControlHandler {
  if (!defaultOAuthControlHandler) {
    defaultOAuthControlHandler = new GatewayOAuthControlHandler({ sendEvent });
  }
  return defaultOAuthControlHandler;
}

function resolveDefaultOpsControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayOpsControlHandler {
  if (!defaultOpsControlHandler) {
    defaultOpsControlHandler = new GatewayOpsControlHandler({ sendEvent });
  }
  return defaultOpsControlHandler;
}

function resolveDefaultCockpitControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): GatewayCockpitControlHandler {
  if (!defaultCockpitControlHandler) {
    defaultCockpitControlHandler = new GatewayCockpitControlHandler({ sendEvent });
  }
  return defaultCockpitControlHandler;
}

async function resolveDefaultCodexControlHandler(
  sendEvent?: (type: string, payload: unknown) => void,
): Promise<GatewayCodexControlHandlerLike | null> {
  if (defaultCodexControlHandler) {
    return defaultCodexControlHandler;
  }
  try {
    const loaded = (await import(CODEX_CONTROL_MODULE_PATH)) as {
      GatewayCodexControlHandler?: new (deps?: {
        sendEvent?: (type: string, payload: unknown) => void;
      }) => GatewayCodexControlHandlerLike;
    };
    if (typeof loaded.GatewayCodexControlHandler !== 'function') {
      return null;
    }
    defaultCodexControlHandler = new loaded.GatewayCodexControlHandler({ sendEvent });
    return defaultCodexControlHandler;
  } catch (error: unknown) {
    logger.debug('[Gateway] Codex control handler unavailable:', error);
    return null;
  }
}

const READ_ONLY_GATEWAY_METHODS = new Set<string>([
  'hello',
  'ping',
  'subscribe',
  'session.state',
  'session.list',
  'session.branches.list',
  'sessions.branches.list',
  'chat.history',
  'canvas.document.read',
  'board.get',
  'device.pair.list',
  'device.pair.request',
  'update.status',
  'update.check',
  'meeting.status',
  'meeting.transcript',
  'meeting.transcript.get',
  'meeting.sessions.list',
  'approvals.list',
  'artifacts.list',
  'artifacts.diff',
  'memory.recall',
  'memory.sources',
  'mode.get',
  'mode.escalation.list',
  'capabilities.list',
  'cron.list',
  'sessions.groups.list',
  'desktop.resources',
  'room.status',
  'codex.list',
  'codex.get',
  'codex.search',
  'codex.query',
  'codex.status',
  'conversation.get',
  'conversation.list',
  'message.list',
  'thread.list',
  'pin.list',
  'follow.list',
  'mention.list',
  'conversation.approval.list',
  'conversation.approval.audit.list',
  'decision.list',
  'decision.get',
  'ops.status',
  'mail.status',
  'voice.status',
  'mcp.list',
  'oauth.list',
]);

const PAIRING_ADMIN_GATEWAY_METHODS = new Set<string>([
  'device.pair.approve',
  'device.pair.reject',
  'device.pair.remove',
  'device.pair.rename',
  'device.token.revoke',
]);

const APPROVAL_RESOLVE_GATEWAY_METHODS = new Set<string>([
  'approval.resolve',
  'approvals.resolve',
  'conversation.approval.decide',
  'conversation.approval.reconcile',
  'decision.answer',
  'decision.reconcile',
  'decision.cancel',
]);

const ADMIN_ONLY_GATEWAY_METHODS = new Set<string>([
  'update.run',
  'selfmod.preview',
  'selfmod.apply',
  'selfmod.rollback',
  'capabilities.enable',
  'capabilities.disable',
]);

function hasOperatorScope(scopes: readonly string[], required: string): boolean {
  if (scopes.includes('operator.admin')) {
    return true;
  }
  if (required === 'operator.read') {
    return scopes.includes('operator.read') || scopes.includes('operator.write');
  }
  return scopes.includes(required);
}

function checkDeviceCallerScope(
  method: string,
  params: Record<string, unknown>,
  caller: GatewayCallerAuthContext,
): string | null {
  if (method === 'hello' || method === 'ping' || method === 'subscribe') {
    return null;
  }
  if (method === 'device.token.rotate') {
    const targetDeviceId = String(params.deviceId || '').trim();
    if (hasOperatorScope(caller.scopes, 'operator.pairing')) {
      return null;
    }
    if (caller.deviceId && targetDeviceId === caller.deviceId && hasOperatorScope(caller.scopes, 'operator.read')) {
      return null;
    }
    return `Caller device lacks required scope "operator.pairing" for method "${method}".`;
  }
  if (ADMIN_ONLY_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.admin')
      ? null
      : `Caller device lacks required scope "operator.admin" for method "${method}".`;
  }
  if (PAIRING_ADMIN_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.pairing')
      ? null
      : `Caller device lacks required scope "operator.pairing" for method "${method}".`;
  }
  if (APPROVAL_RESOLVE_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.approvals')
      ? null
      : `Caller device lacks required scope "operator.approvals" for method "${method}".`;
  }
  if (READ_ONLY_GATEWAY_METHODS.has(method)) {
    return hasOperatorScope(caller.scopes, 'operator.read')
      ? null
      : `Caller device lacks required scope "operator.read" for method "${method}".`;
  }
  return hasOperatorScope(caller.scopes, 'operator.write')
    ? null
    : `Caller device lacks required scope "operator.write" for method "${method}".`;
}

