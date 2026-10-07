import * as http from 'http';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';

export class WebAppRuntimeChatRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/web/chat/side' && req.method === 'POST') {
      await this.service.handleZavorthControlSideChatRequest(req, res, deps);
      return true;
    }

    if (pathname === '/api/web/chat/steer' && req.method === 'POST') {
      await this.service.handleZavorthControlSteerChatRequest(req, res, deps);
      return true;
    }

    return false;
  }
}
