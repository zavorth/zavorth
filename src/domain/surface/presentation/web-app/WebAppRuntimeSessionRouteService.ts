import * as http from 'http';
import { GATEWAY_SESSION_ROUTE_PATHS } from '../../../../contracts/channel/GatewayContract.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';
import type { WebAppRuntimeStateRouteHelpers } from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeSessionRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
    helpers: WebAppRuntimeStateRouteHelpers,
  ): Promise<boolean> {
    if (pathname === '/api/web/session' && req.method === 'GET') {
      const requestedSessionId = String(url.searchParams.get('sessionId') || '').trim();
      const sessionId = requestedSessionId || deps.realtime.createSession();
      deps.realtime.ensureSession(sessionId);
      await deps.realtime.captureBaseline(sessionId);
      deps.writeJson(
        res,
        {
          ok: true,
          sessionId,
          chatId: deps.realtime.getChatId(sessionId),
          continuity: (await deps.realtime.getResolvedSnapshot(sessionId)).continuity,
          auth: deps.auth.getStatus(),
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/session/continuity' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const snapshot = await deps.realtime.getResolvedSnapshot(sessionId);
      deps.writeJson(res, { ok: true, continuity: snapshot.continuity }, 200);
      return true;
    }

    if (pathname === '/api/web/session/replay' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const snapshot = await deps.realtime.getResolvedSnapshot(sessionId);
      deps.writeJson(res, { ok: true, replay: snapshot.replay }, 200);
      return true;
    }

    if (pathname === '/api/web/session/handoff' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const snapshot = await deps.realtime.getResolvedSnapshot(sessionId);
      deps.writeJson(res, { ok: true, handoff: snapshot.handoff }, 200);
      return true;
    }

    if (helpers.isCanonicalSessionPlaneRoute(pathname) && req.method === 'GET') {
      const sessionTools = deps.runtimeSessionTools || deps.sessionTools;
      if (!sessionTools) {
        deps.writeJson(res, { ok: false, error: 'Session tools indisponiveis.' }, 503);
        return true;
      }
      const sessionId = deps.resolveSessionId(url);
      const canonicalState = await helpers.buildCanonicalStatePayload(sessionId, {
        includeSessionsList: true,
        historyMode: 'fast',
        sessionPlaneMode: 'full',
        snapshotMode: 'cached',
        agentRunQuery: this.service.buildAgentRunQuery(url),
        includeMemoryRecall: false,
        includeGateway: false,
        includeCapabilityPlane: false,
        includeArtifactPlane: false,
        includeSelfmodPlane: false,
        includeResourcePlane: false,
        includeCompanionPlane: false,
        includeModeEscalation: false,
      });
      deps.writeJson(
        res,
        this.service.buildCanonicalStateResponse(canonicalState, {
          gateway: this.service.buildSessionToolsGatewaySnapshot(canonicalState),
          sessionTools: sessionTools.buildSnapshot({
            sessionId,
            chatId: deps.realtime.getChatId(sessionId),
            userId: deps.runtime.webUserId,
          }),
        }),
        200,
      );
      return true;
    }

    if (pathname === GATEWAY_SESSION_ROUTE_PATHS.history && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const canonicalState = await helpers.buildCanonicalStatePayload(sessionId, {
        includeSessionsList: true,
        historyMode: 'full',
        sessionPlaneMode: 'full',
        snapshotMode: 'cached',
        agentRunQuery: this.service.buildAgentRunQuery(url),
        includeMemoryRecall: false,
        includeGateway: false,
        includeCapabilityPlane: false,
        includeArtifactPlane: false,
        includeSelfmodPlane: false,
        includeResourcePlane: false,
        includeCompanionPlane: false,
        includeModeEscalation: false,
      });
      deps.writeJson(res, this.service.buildCanonicalStateResponse(canonicalState), 200);
      return true;
    }

    return false;
  }
}
