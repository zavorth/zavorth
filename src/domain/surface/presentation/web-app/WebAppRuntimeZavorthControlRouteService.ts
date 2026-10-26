import * as http from 'http';

import { ZavorthDailyUseGuiCertificationService } from '../../../../application/services/ZavorthDailyUseGuiCertificationService.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';
import { readAgentGatewaySnapshot } from './web-app-runtime-route/WebAppAgentGatewaySnapshotSupport.js';
import type { RuntimeRecord } from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeZavorthControlRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/web/zavorthControl' && req.method === 'GET') {
      const activeSessionId = String(url.searchParams.get('sessionId') || '').trim() || null;
      const agentRunQuery = this.service.buildAgentRunQuery(url);
      const generatedAt = new Date().toISOString();
      const contractAdapter = await this.service.buildZavorthControlContractAdapterProjection(url, deps);
      const snapshot =
        (readAgentGatewaySnapshot(
          deps.agentGateway,
          this.service.buildAgentRunSnapshotOptions(activeSessionId, agentRunQuery) as Record<string, unknown>,
        ) as RuntimeRecord | null) ||
        this.service.buildUnavailableAgentGatewaySnapshot(
          generatedAt,
          this.service.buildAgentRunSnapshotOptions(activeSessionId, agentRunQuery),
        );
      const providerCockpit = await this.service.buildProviderCockpitProjection(url);
      const providerSelectionUx = await this.service.buildProviderSelectionProjection(url);
      const providerPreference = await this.service.buildProviderPreferenceProjection();
      const visualReceipts = this.service.buildVisualReceiptsProjection(url);
      const sensitiveActionFlowUx = this.service.buildSensitiveActionFlowUxProjection(url);
      const baseSnapshot = this.service.attachSensitiveActionFlowUx(
        this.service.attachVisualReceipts(this.service.attachLlmRuntimeTelemetry(snapshot), visualReceipts),
        sensitiveActionFlowUx,
      );
      const activeMissionUx = this.service.buildActiveMissionUxProjection({
        runtimeSnapshot: baseSnapshot,
        sensitiveActionFlowUx,
        visualReceipts,
        providerSelectionUx,
        providerPreference,
      });
      const approvalActionCardsUx = this.service.buildApprovalActionCardsUxProjection({
        runtimeSnapshot: baseSnapshot,
        sensitiveActionFlowUx,
        visualReceipts,
        activeMissionUx,
      });
      const enrichedSnapshot = this.service.attachProviderCockpit(
        this.service.attachProviderPreference(
          this.service.attachProviderSelection(
            this.service.attachApprovalActionCardsUx(
              this.service.attachActiveMissionUx(baseSnapshot, activeMissionUx),
              approvalActionCardsUx,
            ),
            providerSelectionUx,
          ),
          providerPreference,
        ),
        providerCockpit,
      );
      const zavorthControlSnapshot = this.service.attachZavorthControlContractAdapter(enrichedSnapshot, contractAdapter);
      deps.writeJson(
        res,
        {
          ok: true,
          live: Boolean(deps.agentGateway),
          generatedAt: zavorthControlSnapshot.generatedAt,
          snapshot: zavorthControlSnapshot,
          contractAdapter,
          contractsV1: contractAdapter,
          modelProfile: this.service.buildCurrentModelProfile(zavorthControlSnapshot),
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/web/zavorthControl/contracts-v1' && req.method === 'GET') {
      const contractAdapter = await this.service.buildZavorthControlContractAdapterProjection(url, deps);
      if (!contractAdapter) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'canonical_public_api_unavailable',
            detail: 'ZavorthControl contract adapter requires the runtime API v1 service.',
          },
          503,
        );
        return true;
      }
      deps.writeJson(
        res,
        {
          ok: true,
          generatedAt: contractAdapter.generatedAt,
          contractAdapter,
          contractsV1: contractAdapter,
        },
        200,
      );
      return true;
    }

    if (
      (pathname === '/api/web/zavorthControl/events-v1' || pathname === '/api/web/zavorthControl/events-v1') &&
      req.method === 'GET'
    ) {
      if (!deps.publicApi) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'canonical_public_api_unavailable',
            detail: 'ZavorthControl event wiring requires the runtime API v1 service.',
          },
          503,
        );
        return true;
      }
      const sessionId = String(url.searchParams.get('sessionId') || '').trim() || 'control';
      deps.writeJson(
        res,
        {
          ok: true,
          generatedAt: new Date().toISOString(),
          eventsV1: await deps.publicApi.readRuntimeEvents({ sessionId }),
          safety: {
            projectionOnly: true,
            zavorthControlCanExecute: false,
            policyBrokerRequiredForMutableActions: true,
            rawSecretsSerialized: false,
          },
        },
        200,
      );
      return true;
    }

    if (
      (pathname === '/api/web/zavorthControl/gui-certification-v1' ||
        pathname === '/api/web/zavorthControl/gui-certification-v1') &&
      req.method === 'GET'
    ) {
      if (!deps.publicApi) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'canonical_public_api_unavailable',
            detail: 'Daily-use GUI certification requires the runtime API v1 service.',
          },
          503,
        );
        return true;
      }
      const sessionId = String(url.searchParams.get('sessionId') || '').trim() || 'control';
      const request = String(url.searchParams.get('q') || url.searchParams.get('request') || '').trim();
      deps.writeJson(
        res,
        {
          ok: true,
          generatedAt: new Date().toISOString(),
          certification: await new ZavorthDailyUseGuiCertificationService().certify({
            publicApi: deps.publicApi,
            sessionId,
            request,
          }),
          safety: {
            projectionOnly: true,
            zavorthControlCanExecute: false,
            desktopCanBypassRuntime: false,
            policyBrokerRequiredForMutableActions: true,
            rawSecretsSerialized: false,
          },
        },
        200,
      );
      return true;
    }

    if (
      (pathname === '/api/web/zavorthControl/actions' || pathname === '/api/web/zavorthControl/actions') &&
      req.method === 'POST'
    ) {
      await this.service.handleZavorthControlActionRequest(req, res, deps);
      return true;
    }

    if (
      (pathname === '/api/web/zavorthControl/chat-v1' || pathname === '/api/web/zavorthControl/chat-v1') &&
      req.method === 'POST'
    ) {
      await this.service.handleZavorthControlChatRequest(req, res, deps);
      return true;
    }

    if (
      (pathname === '/api/web/zavorthControl/memory' || pathname === '/api/web/zavorthControl/memory') &&
      req.method === 'GET'
    ) {
      deps.writeJson(res, this.service.readZavorthControlMemoryFacts(url), 200);
      return true;
    }

    if (
      (pathname === '/api/web/zavorthControl/memory' || pathname === '/api/web/zavorthControl/memory') &&
      req.method === 'POST'
    ) {
      const body = await deps.readJsonBody(req);
      deps.writeJson(res, this.service.applyZavorthControlMemoryAction(url, body), 200);
      return true;
    }

    return false;
  }
}
