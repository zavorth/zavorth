import * as http from 'http';
import { WebAppSurfaceRouteService } from '../../../../src/domain/surface/application/WebAppSurfaceRouteService.js';
import { type WebAppSurfaceRouteDeps } from '../../../../src/domain/surface/application/services/web-app-surface-route/WebAppSurfaceRouteTypes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('WebApp skill catalog routes', () => {
  function createDeps(
    overrides: Partial<WebAppSurfaceRouteDeps> = {},
  ): WebAppSurfaceRouteDeps {
    return {
      operatorBrief: undefined,
      productObservability: undefined,
      capabilityCatalog: undefined,
      runtimeGateway: undefined,
      gateway: undefined,
      gatewayChannelRegistry: undefined,
      gatewayChannelRouter: undefined,
      runtime: undefined,
      realtime: undefined,
      buildMemoryPlaneSnapshot: asPartial<WebAppSurfaceRouteDeps['buildMemoryPlaneSnapshot']>(jest.fn(async () => null)),
      resolveSessionId: jest.fn(() => 'session-web-1'),
      channelMesh: undefined,
      channelActions: undefined,
      remoteTransports: undefined,
      remoteTransportActions: undefined,
      remoteTransportDoctor: undefined,
      runtimeToolSurface: undefined,
      toolSurface: undefined,
      pluginRegistry: undefined,
      pluginActions: undefined,
      platformRegistry: undefined,
      platformActions: undefined,
      platformCatalogSync: undefined,
      platformPublisher: undefined,
      hookPipeline: undefined,
      hookPlane: undefined,
      workspaceExtensions: undefined,
      runtimeModes: undefined,
      securityMesh: undefined,
      teamCatalog: undefined,
      tenantGovernance: undefined,
      tenantGovernanceActions: undefined,
      codexRemote: undefined,
      codexRemoteActions: undefined,
      operationsActions: undefined,
      zavorthBridgeMobileAccess: undefined,
      integrationHub: undefined,
      skillCatalogApi: undefined,
      skillMcpSidecar: undefined,
      skillLibraryPresentation: undefined,
      skillInstallPlanPresentation: undefined,
      providerControlPlane: undefined,
      agentOperatingSystem: undefined,
      agentOperatingSystemActions: undefined,
      writeJson: jest.fn(),
      readJsonBody: jest.fn(async () => ({})),
      workspaceRoot: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      AIGatewayGateway: undefined,
      AIGatewayGatewayLauncher: undefined,
      AIGatewayCompatibilityDoctor: undefined,
      AIGatewayUpstreamSync: undefined,
      ...overrides,
    };
  }

  it('exposes the shared skill catalog on the protected web surface', async () => {
    const routeService = new WebAppSurfaceRouteService();
    const res = {} as http.ServerResponse;
    const req = { method: 'GET' } as http.IncomingMessage;
    const writeJson = jest.fn();
    const deps = createDeps({
      writeJson,
      skillCatalogApi: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { total: 7, visible: 2, imported: 7, local: 0, recipes: 3, readyRecipes: 3, recommendations: 1 },
          entries: [{ id: 'skill:chrome-devtools', name: 'chrome-devtools' }],
          recipes: [{ id: 'security-hardening', label: 'Hardening e auditoria de seguranca' }],
          selected: null,
          selectedRecipe: null,
          recommendations: [{ id: 'security-hardening', kind: 'recipe', label: 'Hardening e auditoria de seguranca' }],
        })),
      }),
    });

    const handled = await routeService.handleRequest(
      req,
      res,
      new URL('http://localhost/api/web/skills?q=security'),
      '/api/web/skills',
      deps,
    );

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledWith(
      res,
      expect.objectContaining({
        ok: true,
        skills: expect.objectContaining({
          summary: expect.objectContaining({
            total: 7,
          }),
        }),
      }),
      200,
    );
  });

  it('exposes the MCP view of the skill plane', async () => {
    const routeService = new WebAppSurfaceRouteService();
    const res = {} as http.ServerResponse;
    const req = { method: 'GET' } as http.IncomingMessage;
    const writeJson = jest.fn();
    const deps = createDeps({
      writeJson,
      skillMcpSidecar: asPartial({
        buildSnapshot: jest.fn(() => ({
          capability: 'skill-catalog',
          summary: { tools: 4, resources: 10 },
        })),
      }),
    });

    const handled = await routeService.handleRequest(
      req,
      res,
      new URL('http://localhost/api/web/skills/mcp'),
      '/api/web/skills/mcp',
      deps,
    );

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledWith(
      res,
      expect.objectContaining({
        ok: true,
        mcp: expect.objectContaining({
          capability: 'skill-catalog',
        }),
      }),
      200,
    );
  });

  it('exposes the presentation library view of the skill plane', async () => {
    const routeService = new WebAppSurfaceRouteService();
    const res = {} as http.ServerResponse;
    const req = { method: 'GET' } as http.IncomingMessage;
    const writeJson = jest.fn();
    const deps = createDeps({
      writeJson,
      skillLibraryPresentation: asPartial({
        buildSnapshot: jest.fn(() => ({
          catalog: {
            selected: null,
            selectedRecipe: null,
          },
          actions: [{ command: '/skills library' }],
        })),
      }),
    });

    const handled = await routeService.handleRequest(
      req,
      res,
      new URL('http://localhost/api/web/skills/library?q=security'),
      '/api/web/skills/library',
      deps,
    );

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledWith(
      res,
      expect.objectContaining({
        ok: true,
        library: expect.any(Object),
        actions: expect.arrayContaining([expect.objectContaining({ command: '/skills library' })]),
      }),
      200,
    );
  });

  it('exposes the install plan view of the skill plane', async () => {
    const routeService = new WebAppSurfaceRouteService();
    const res = {} as http.ServerResponse;
    const req = { method: 'GET' } as http.IncomingMessage;
    const writeJson = jest.fn();
    const deps = createDeps({
      writeJson,
      skillInstallPlanPresentation: asPartial({
        buildSnapshot: jest.fn(() => ({
          focus: { kind: 'recipe', id: 'security-hardening' },
          steps: [{ label: 'Abrir recipe', command: '/skills recipe security-hardening' }],
          actions: [{ command: '/skills plan recipe security-hardening' }],
        })),
      }),
    });

    const handled = await routeService.handleRequest(
      req,
      res,
      new URL('http://localhost/api/web/skills/install-plan?recipe=security-hardening'),
      '/api/web/skills/install-plan',
      deps,
    );

    expect(handled).toBe(true);
    expect(writeJson).toHaveBeenCalledWith(
      res,
      expect.objectContaining({
        ok: true,
        plan: expect.any(Object),
        focus: expect.objectContaining({ kind: 'recipe' }),
      }),
      200,
    );
  });
});
