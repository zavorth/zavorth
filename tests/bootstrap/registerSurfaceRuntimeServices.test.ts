import { registerSurfaceRuntimeServices, type SurfaceRuntimeServiceBag } from '../../src/bootstrap/registerSurfaceRuntimeServices.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import type { ActorSqliteStore } from '../../src/infrastructure/actors/ActorSqliteStore.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asService = ((input: unknown) => input) as AnyAsPartial;

function fakeBag(overrides: { actorStoreClose?: jest.Mock } = {}): SurfaceRuntimeServiceBag {
  const actorStore = {
    close: overrides.actorStoreClose || jest.fn(),
  } as unknown as ActorSqliteStore;
  return {
    botGateway: asService({ id: 'bot-gateway' }),
    coreOrchestrator: asService({ id: 'core-orchestrator' }),
    discordSurfacePolicyService: asService({ id: 'discord-policy' }),
    runtimeDiagnosticsService: asService({ id: 'runtime-diagnostics' }),
    gatewaySessionStoreService: asService({ id: 'session-store' }),
    gatewaySessionService: asService({ id: 'session-service' }),
    gatewaySessionReadModelService: asService({ id: 'session-read-model' }),
    gatewaySessionToolsService: asService({ id: 'session-tools' }),
    sessionToolsService: asService({ id: 'zavorth-session-tools' }),
    gatewayChannelRegistryService: asService({ id: 'channel-registry' }),
    gatewayChannelRouterService: asService({ id: 'channel-router' }),
    memoryService: asService({ id: 'memory' }),
    sessionPlaneService: asService({ id: 'session-plane' }),
    memoryPlaneService: asService({ id: 'memory-plane' }),
    toolSurfaceService: asService({ id: 'tool-surface' }),
    gatewayService: asService({ id: 'gateway' }),
    selfModificationCommandService: asService({ id: 'self-modification' }),
    sharedSurfaceCommandService: asService({ id: 'surface-commands' }),
    internalSurfaceApiService: asService({ id: 'surface-api' }),
    actorSqliteStore: actorStore,
    actorRegistryService: asService({ id: 'actor-registry' }),
    actorAccessService: asService({ id: 'actor-access' }),
    triggerPolicyService: asService({ id: 'trigger-policy' }),
    couponService: asService({ id: 'coupon' }),
    actorAuditService: asService({ id: 'actor-audit' }),
    actorCommandDispatcher: asService({ id: 'actor-dispatcher' }),
    centralChannelRuntime: asService({ id: 'central-runtime' }),
  };
}

describe('registerSurfaceRuntimeServices', () => {
  beforeEach(() => {
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('registers every surface runtime composition service in the container', () => {
    registerSurfaceRuntimeServices(fakeBag());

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
    ];
    for (const token of tokens) {
      expect(ServiceRegistry.has(token)).toBe(true);
      expect(ServiceRegistry.get(token)).toBeTruthy();
    }
  });

  it('is idempotent so recomposition in tests never throws on duplicates', () => {
    registerSurfaceRuntimeServices(fakeBag());
    expect(() => registerSurfaceRuntimeServices(fakeBag())).not.toThrow();
  });

  it('closes the actor sqlite store when the container unwinds', () => {
    const actorStoreClose = jest.fn();
    registerSurfaceRuntimeServices(fakeBag({ actorStoreClose }));

    expect(actorStoreClose).not.toHaveBeenCalled();
    ServiceRegistry.disposeAll();
    expect(actorStoreClose).toHaveBeenCalledTimes(1);
    expect(ServiceRegistry.has(ServiceTokens.ActorSqliteStore)).toBe(false);
  });
});
