/**
 * Live wiring: routes owned by WebAppRouteRuntime must be reachable through
 * WebAppRuntimeRouteService.handleRequest (the composition entrypoint).
 *
 * The desktop calls GET /api/marketplace/toolsets; before the delegation was
 * wired, that route existed only in the unmounted runtime handler, so the
 * live service returned false and the caller saw a 404.
 */

import * as http from 'http';
import { describe, expect, it, jest } from '@jest/globals';
import {
  WebAppRuntimeRouteService,
  type WebAppRuntimeRouteDeps,
} from '../../../../../src/domain/surface/presentation/web-app/WebAppRuntimeRouteService.js';

function minimalDeps(writeJson: ReturnType<typeof jest.fn>): WebAppRuntimeRouteDeps {
  return {
    readJsonBody: async () => ({}),
    writeJson,
  } as unknown as WebAppRuntimeRouteDeps;
}

describe('WebAppRuntimeRouteService runtime delegation', () => {
  it('serves GET /api/marketplace/toolsets through the live entrypoint', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const writeJson = jest.fn();
    const req = { method: 'GET' } as http.IncomingMessage;
    const res = {} as http.ServerResponse;
    const url = new URL('http://localhost/api/marketplace/toolsets');

    const handled = await routeService.handleRequest(req, res, url, '/api/marketplace/toolsets', minimalDeps(writeJson));

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledTimes(1);
    const [, body, status] = writeJson.mock.calls[0] as [unknown, { ok: boolean; toolsets: Array<{ id: string }> }, number];
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.toolsets.some((toolset) => toolset.id === 'web')).toBe(true);
  });

  it('still falls through (false) for routes nobody owns', async () => {
    const routeService = new WebAppRuntimeRouteService();
    const writeJson = jest.fn();
    const req = { method: 'GET' } as http.IncomingMessage;
    const res = {} as http.ServerResponse;
    const url = new URL('http://localhost/api/route-that-does-not-exist');

    const handled = await routeService.handleRequest(
      req,
      res,
      url,
      '/api/route-that-does-not-exist',
      minimalDeps(writeJson),
    );

    expect(handled).toBe(false);
  });
});
