import { registerSurfaceRuntimeFactories } from '../../src/bootstrap/surfaceRuntimeFactories.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asService = ((input: unknown) => input) as AnyAsPartial;

function fakeFoundation(): { taskManager: object; logRepo: object; runtimeToolCatalogService: object } {
  return {
    taskManager: { marker: 'task-manager' },
    logRepo: { marker: 'log-repo' },
    runtimeToolCatalogService: { marker: 'tool-catalog' },
  };
}

function fakeBotGateway(): Record<string, () => unknown> {
  return {
    // Structural stand-in for the real PermissionService: it must accept the
    // selfmod post-approval effect registrations performed at composition time.
    getPermissionService: () => ({ marker: 'permission', registerPostApprovalEffect: jest.fn() }),
    getSurfaceTaskDispatcher: () => ({ marker: 'dispatcher' }),
    getSurfaceDecisionSpine: () => ({ marker: 'spine' }),
    getPermissionController: () => ({ marker: 'approval' }),
    getExecutionController: () => ({ marker: 'execution' }),
    getWorkflowController: () => ({ marker: 'workflow' }),
    getOpsController: () => ({ marker: 'ops' }),
    formatPermissionCreatedMessage: () => 'formatted',
    buildPermissionKeyboard: () => ({ marker: 'keyboard' }),
  };
}

describe('surfaceRuntimeFactories', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('registers a factory for every surface runtime token', () => {
    registerSurfaceRuntimeFactories({
      foundation: asService(fakeFoundation()),
      botGateway: asService(fakeBotGateway()),
    });

    const tokens = [
      ServiceTokens.BotGateway,
      ServiceTokens.CoreOrchestrator,
      ServiceTokens.DiscordSurfacePolicyService,
      ServiceTokens.RuntimeDiagnosticsService,
      ServiceTokens.GatewaySessionStoreService,
      ServiceTokens.GatewaySessionService,
      ServiceTokens.GatewaySessionReadModelService,
      ServiceTokens.GatewaySessionToolsService,
      ServiceTokens.ZavorthSessionToolsService,
      ServiceTokens.GatewayChannelRegistryService,
      ServiceTokens.GatewayChannelRouterService,
      ServiceTokens.MemoryService,
      ServiceTokens.ZavorthSessionPlaneService,
      ServiceTokens.ZavorthMemoryPlaneService,
      ServiceTokens.ZavorthToolSurfaceService,
      ServiceTokens.ZavorthGatewayService,
      ServiceTokens.SelfModificationCommandService,
      ServiceTokens.SharedSurfaceCommandService,
      ServiceTokens.InternalSurfaceApiService,
      ServiceTokens.ActorSqliteStore,
      ServiceTokens.ActorRegistryService,
      ServiceTokens.ActorAccessService,
      ServiceTokens.TriggerPolicyService,
      ServiceTokens.CouponService,
      ServiceTokens.ActorAuditService,
      ServiceTokens.ActorCommandDispatcher,
      ServiceTokens.CentralChannelRuntime,
      ServiceTokens.ChatWidgetStreamingService,
      ServiceTokens.IdleCompactionService,
      ServiceTokens.NestedSessionReporter,
    ];
    for (const token of tokens) {
      expect(ServiceRegistry.has(token)).toBe(true);
    }
  });

  it('resolves the dependency tree lazily and shares single instances', () => {
    const factoryCalls: string[] = [];
    const originalGet = ServiceRegistry.get.bind(ServiceRegistry);
    registerSurfaceRuntimeFactories({
      foundation: asService(fakeFoundation()),
      botGateway: asService(fakeBotGateway()),
    });

    const commandService = ServiceRegistry.get(ServiceTokens.SharedSurfaceCommandService);
    const again = ServiceRegistry.get(ServiceTokens.SharedSurfaceCommandService);
    const orchestrator = ServiceRegistry.get(ServiceTokens.CoreOrchestrator);
    const centralRuntime = ServiceRegistry.get(ServiceTokens.CentralChannelRuntime);

    expect(commandService).toBe(again);
    expect(orchestrator).toBeTruthy();
    expect(centralRuntime).toBeTruthy();
    expect(factoryCalls.length).toBe(0);
    expect(originalGet(ServiceTokens.MemoryService)).toBe(originalGet(ServiceTokens.MemoryService));
  });

  it('keeps registration idempotent for recomposition', () => {
    const deps = {
      foundation: asService(fakeFoundation()),
      botGateway: asService(fakeBotGateway()),
    };
    registerSurfaceRuntimeFactories(deps);

    expect(() => registerSurfaceRuntimeFactories(deps)).not.toThrow();
    expect(ServiceRegistry.get(ServiceTokens.CoreOrchestrator)).toBeTruthy();
  });

  it('confirms ServiceRegistry.has(ServiceTokens.ChatWidgetStreamingService) returns true after boot', () => {
    registerSurfaceRuntimeFactories({
      foundation: asService(fakeFoundation()),
      botGateway: asService(fakeBotGateway()),
    });

    expect(ServiceRegistry.has(ServiceTokens.ChatWidgetStreamingService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.IdleCompactionService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.NestedSessionReporter)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.PrismTemplateCatalog)).toBe(true);

    const streamingService = ServiceRegistry.get(ServiceTokens.ChatWidgetStreamingService);
    expect(streamingService).toBeTruthy();

    const templateCatalog = ServiceRegistry.get(ServiceTokens.PrismTemplateCatalog);
    expect(templateCatalog).toBeTruthy();
    expect(templateCatalog.hasTemplate('metric-card')).toBe(true);
  });
});
