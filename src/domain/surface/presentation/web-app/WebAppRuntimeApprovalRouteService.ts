import * as http from 'http';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';
import { asRecord } from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeApprovalRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/approval-action-cards' && req.method === 'GET') {
      const sensitiveActionFlowUx = this.service.buildSensitiveActionFlowUxProjection(url);
      const visualReceipts = this.service.buildVisualReceiptsProjection(url);
      const activeMissionUx = this.service.buildActiveMissionUxProjection({
        runtimeSnapshot: {},
        sensitiveActionFlowUx,
        visualReceipts,
        providerSelectionUx: {},
        providerPreference: {},
      });
      const approvalActionCardsUx = this.service.buildApprovalActionCardsUxProjection({
        runtimeSnapshot: {},
        sensitiveActionFlowUx,
        visualReceipts,
        activeMissionUx,
      });
      const cards = Array.isArray(approvalActionCardsUx.cards) ? approvalActionCardsUx.cards : [];
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: approvalActionCardsUx.generatedAt,
          // Flat contract alias: desktop consumers read `cards`/`approvals`.
          cards,
          approvalActionCardsUx,
          safety: approvalActionCardsUx.zavorthControlProjection,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/active-mission' && req.method === 'GET') {
      const sensitiveActionFlowUx = this.service.buildSensitiveActionFlowUxProjection(url);
      const visualReceipts = this.service.buildVisualReceiptsProjection(url);
      const providerSelectionUx = await this.service.buildProviderSelectionProjection(url);
      const providerPreference = await this.service.buildProviderPreferenceProjection();
      const activeMissionUx = this.service.buildActiveMissionUxProjection({
        runtimeSnapshot: {},
        sensitiveActionFlowUx,
        visualReceipts,
        providerSelectionUx,
        providerPreference,
      });
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: activeMissionUx.generatedAt,
          activeMissionUx,
          safety: activeMissionUx.safety,
        },
        200,
      );
      return true;
    }

    if (pathname === '/api/sensitive-action-flow' && req.method === 'GET') {
      const sensitiveActionFlowUx = this.service.buildSensitiveActionFlowUxProjection(url);
      deps.writeJson(
        res,
        {
          ok: true,
          live: false,
          generatedAt: sensitiveActionFlowUx.generatedAt,
          sensitiveActionFlowUx,
          safety: asRecord(asRecord(sensitiveActionFlowUx.card)?.safety) || {
            zavorthControlCanExecute: false,
            rawSecretsSerialized: false,
          },
        },
        200,
      );
      return true;
    }

    return false;
  }
}
