import * as http from 'http';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';
import type { WebAppRuntimeStateRouteHelpers } from './WebAppRuntimeStateRouteSupport.js';

export class WebAppRuntimeStateOpsRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
    helpers: WebAppRuntimeStateRouteHelpers,
  ): Promise<boolean> {
    if (pathname === '/api/web/state' && req.method === 'GET') {
      await this.service.handleStateRequest(res, url, deps, helpers);
      return true;
    }

    if (pathname === '/api/web/ops/quality' && req.method === 'GET') {
      const sessionId = deps.resolveSessionId(url);
      const quality = await deps.buildOpsQuality(sessionId);
      deps.writeJson(
        res,
        {
          ok: true,
          quality: quality || {
            generatedAt: new Date().toISOString(),
            score: 0,
            healthy: false,
            summary: {
              recoveryState: 'degraded',
              learningPending: 0,
              quarantinedItems: 0,
              memoryPressure: 'ok',
            },
            operations: {
              uptime: 0,
              components: {
                database: 'error',
                eventBus: 'error',
              },
            },
            learning: {
              totalCandidates: 0,
              acceptedRate: 0,
              rejectedRate: 0,
              promotedRate: 0,
              averageScore: 0,
              pending: 0,
              quarantined: 0,
            },
            memory: {
              totalEntries: 0,
              episodic: 0,
              semantic: 0,
              procedural: 0,
              averageBudgetUsage: 0,
              pressure: 'ok',
            },
            platform: {
              total: 0,
              trusted: 0,
              reviewPending: 0,
              quarantined: 0,
              learnedLocal: 0,
            },
          },
        },
        200,
      );
      return true;
    }

    return false;
  }
}
