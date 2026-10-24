
import { normalizeGatewayControlReplayMode } from './controlSocketProtocol.js';
import type {
  GatewayConnectionState,
  GatewayControlReplayMode,
  GatewayControlSocketDeps,
  GatewayControlSocketRequest,
  GatewayControlSocketSendError,
  GatewayControlSocketSendResponse,
} from './controlSocketTypes.js';
import type { ZavorthGatewayRuntimeSnapshot } from '../ZavorthGatewayRuntimeService.js';
import { asErrorLike } from '../../utils/errorLike.js';
import { DesktopSessionResumeCompactionService } from '../desktop-bridge/DesktopSessionResumeCompactionService.js';
import { DesktopConfigBridgeService } from '../desktop-bridge/DesktopConfigBridgeService.js';
import { handleCronManage } from './controlSocketCronManage.js';

function parseGatewayControlSocketRequest(rawMessage: string): GatewayControlSocketRequest {
  return JSON.parse(rawMessage);
}

function getRequestParams(request: GatewayControlSocketRequest): Record<string, unknown> {
  return request.params && typeof request.params === 'object'
    ? request.params
    : {};
}

function getTargetSessionId(params: Record<string, unknown>, state: GatewayConnectionState): string {
  return String(params.sessionId || '').trim() || state.sessionId;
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

export async function handleGatewayControlSocketMessage(input: {
  rawMessage: string;
  state: GatewayConnectionState;
  deps: GatewayControlSocketDeps;
  activateSession: (sessionId: string, replayMode: GatewayControlReplayMode) => Promise<void>;
  sendResponse: GatewayControlSocketSendResponse;
  sendError: GatewayControlSocketSendError;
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

  try {
    if (method === 'hello') {
      const runtime = await buildRuntimeForSession(input.deps, input.state.sessionId);
      input.sendResponse(requestId, {
        sessionId: input.state.sessionId,
        chatId: input.deps.getChatId(input.state.sessionId),
        controlPlane: runtime.controlPlane,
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
      const payload = await input.deps.spawnSession({
        sessionId: String(params.sessionId || '').trim() || input.state.sessionId,
        message: String(params.message || '').trim() || undefined,
        platform: String(params.platform || '').trim() || 'web',
      });
      const newSessionId = String((payload as { sessionId?: string; spawn?: { sessionId?: string } }).sessionId || (payload as { sessionId?: string; spawn?: { sessionId?: string } }).spawn?.sessionId || '').trim();
      if (newSessionId) {
        await input.activateSession(newSessionId, 'full');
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
        sessions: payload.sessions,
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
      const payload = await input.deps.processChatSend({
        ...params,
        sessionId: targetSessionId,
        platform: String(params.platform || '').trim() || 'web',
      });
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

    if (method.startsWith('studio.')) {
      const userId = input.deps.getUserId();
      let payload: unknown;
      switch (method) {
        case 'studio.list':
          if (!input.deps.studioList) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioList(userId);
          break;
        case 'studio.create':
          if (!input.deps.studioCreate) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioCreate(userId, String(params.title || ''), typeof params.spaceId === 'string' ? params.spaceId : undefined);
          break;
        case 'studio.space.list':
          if (!input.deps.studioSpaceList) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioSpaceList(userId, params);
          break;
        case 'studio.space.create':
          if (!input.deps.studioSpaceCreate) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioSpaceCreate(userId, params);
          break;
        case 'studio.space.rename':
          if (!input.deps.studioSpaceRename) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioSpaceRename(userId, params);
          break;
        case 'studio.space.members.list':
          if (!input.deps.studioSpaceMembersList) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioSpaceMembersList(userId, String(params.spaceId || ''));
          break;
        case 'studio.space.member.add':
          if (!input.deps.studioSpaceMemberAdd) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioSpaceMemberAdd(userId, params);
          break;
        case 'studio.space.member.remove':
          if (!input.deps.studioSpaceMemberRemove) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioSpaceMemberRemove(userId, params);
          break;
        case 'studio.open':
          if (!input.deps.studioOpen) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioOpen(userId, {
            itemId: String(params.itemId || ''),
            ...(typeof params.spaceId === 'string' ? { spaceId: params.spaceId } : {}),
            ...(typeof params.revisionId === 'string' ? { revisionId: params.revisionId } : {}),
          });
          break;
        case 'studio.context.resolve':
          if (!input.deps.studioResolveContext) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioResolveContext(userId, params.target);
          break;
        case 'studio.agent.context':
          if (!input.deps.studioPrepareAgentContext) throw new Error('Studio agent context is unavailable on this gateway.');
          payload = await input.deps.studioPrepareAgentContext(userId, params.target);
          break;
        case 'studio.proposal.list':
          if (!input.deps.studioProposalList) throw new Error('Studio proposal review is unavailable on this gateway.');
          payload = await input.deps.studioProposalList(userId, String(params.itemId || ''));
          break;
        case 'studio.proposal.create':
          if (!input.deps.studioCreateProposal) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioCreateProposal(userId, {
            target: params.target,
            summary: String(params.summary || ''),
            operations: Array.isArray(params.operations) ? params.operations : [],
          });
          break;
        case 'studio.proposal.review':
          if (!input.deps.studioReviewProposal) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioReviewProposal(userId, String(params.proposalId || ''));
          break;
        case 'studio.proposal.decide':
          if (!input.deps.studioDecideProposal) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioDecideProposal(userId, params);
          break;
        case 'studio.share.create':
          if (!input.deps.studioCreateShare) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioCreateShare(userId, params);
          break;
        case 'studio.share.revoke':
          if (!input.deps.studioRevokeShare) throw new Error('Studio is unavailable on this gateway.');
          payload = await input.deps.studioRevokeShare(userId, String(params.shareId || ''));
          break;
        default:
          input.sendError(requestId, 'method_not_found', `Unknown Studio method "${method}".`);
          return;
      }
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
      input.sendResponse(requestId, { ok: true, sessionId: targetSessionId, steered: true });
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

    if (method === 'cron.manage') {
      const payload = await handleCronManage(params, {
        getUserId: () => input.deps.getUserId() || 'gateway:operator',
      });
      input.sendResponse(requestId, payload);
      return;
    }

    input.sendError(
      requestId,
      'unknown_method',
      `Method ${method || '(vazio)'} does not exist in this gateway yet.`,
    );
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const message = error instanceof Error ? err.message : 'Failed to run o metodo do gateway.';
    input.sendError(
      requestId,
      'request_failed',
      message,
    );
  }
}
