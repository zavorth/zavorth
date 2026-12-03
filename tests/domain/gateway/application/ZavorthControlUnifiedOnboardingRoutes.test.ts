import type * as http from 'node:http';
import { ZavorthControlCoreRouteService } from '../../../../src/domain/gateway/application/ZavorthControlCoreRouteService.js';

function createMockResponse() {
  let statusCode = 0;
  let body: unknown = null;
  const res = {
    writeHead: jest.fn(),
    end: jest.fn(),
  } as unknown as http.ServerResponse;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    writeJson: (_res: http.ServerResponse, data: unknown, status = 200) => {
      statusCode = status;
      body = data;
    },
  };
}

describe('ZavorthControlCoreRouteService unified onboarding HTTP routes', () => {
  it('serves localized catalog, snapshot, and validation error handling through gateway core routes', async () => {
    const routes = new ZavorthControlCoreRouteService();
    const deps = {
      nodeHeartbeat: { getLatest: () => null, listAll: () => [] },
      nodeMesh: { listNodes: () => [], getNode: () => null },
      readJsonBody: jest.fn(async () => ({})),
      readRawBody: jest.fn(async () => ''),
      writeJson: jest.fn(),
      writeText: jest.fn(),
      writeRedirect: jest.fn(),
      proactivePermissions: { listPending: () => [], resolve: async () => ({}) },
    };

    const catalogRes = createMockResponse();
    deps.writeJson = catalogRes.writeJson;
    const catalogUrl = new URL('http://127.0.0.1:20128/api/onboarding/unified/catalog?locale=ar');
    const catalogHandled = await routes.handleRequest(
      { method: 'GET', url: catalogUrl.pathname + catalogUrl.search } as http.IncomingMessage,
      catalogRes.res,
      catalogUrl,
      catalogUrl.pathname,
      deps as never,
    );
    expect(catalogHandled).toBe(true);
    expect(catalogRes.getStatus()).toBe(200);
    const catalogPayload = catalogRes.getBody() as {
      success: boolean;
      catalog: { locales: { supported: string[]; catalogBacked: string[] }; channels: Array<{ id: string; summary: string; requirementLabels: string[] }> };
    };
    expect(catalogPayload.success).toBe(true);
    expect(catalogPayload.catalog.locales.supported).toHaveLength(37);
    expect(catalogPayload.catalog.locales.catalogBacked).toHaveLength(37);
    const telegram = catalogPayload.catalog.channels.find((c) => c.id === 'telegram');
    expect(telegram?.summary).toMatch(/[\u0600-\u06FF]/);
    expect(telegram?.requirementLabels[0]).toMatch(/[\u0600-\u06FF]/);

    const snapshotRes = createMockResponse();
    deps.writeJson = snapshotRes.writeJson;
    const snapshotUrl = new URL('http://127.0.0.1:20128/api/onboarding/unified?subjectId=local-user&workspaceId=default');
    const snapshotHandled = await routes.handleRequest(
      { method: 'GET', url: snapshotUrl.pathname + snapshotUrl.search } as http.IncomingMessage,
      snapshotRes.res,
      snapshotUrl,
      snapshotUrl.pathname,
      deps as never,
    );
    expect(snapshotHandled).toBe(true);
    expect(snapshotRes.getStatus()).toBe(200);
    expect((snapshotRes.getBody() as { success: boolean }).success).toBe(true);

    const badPostRes = createMockResponse();
    deps.writeJson = badPostRes.writeJson;
    deps.readJsonBody = jest.fn(async () => ({ action: 'invalid-action' }));
    const postUrl = new URL('http://127.0.0.1:20128/api/onboarding/unified');
    const postHandled = await routes.handleRequest(
      { method: 'POST', url: postUrl.pathname } as http.IncomingMessage,
      badPostRes.res,
      postUrl,
      postUrl.pathname,
      deps as never,
    );
    expect(postHandled).toBe(true);
    expect(badPostRes.getStatus()).toBe(400);
    expect((badPostRes.getBody() as { success: boolean; error: { code: string } }).error.code).toBe(
      'INVALID_ONBOARDING_ACTION',
    );
  });
});
