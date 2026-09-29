import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import type { BotGateway } from '../gateways/channels/telegram/BotGateway.js';
import type { CoreOrchestrator } from '../core/CoreOrchestrator.js';
import type { DiscordSurfacePolicyService } from '../services/DiscordSurfacePolicyService.js';
import type { RuntimeDiagnosticsService } from '../services/RuntimeDiagnosticsService.js';
import type { GatewaySessionStoreService } from '../runtime/sessions/GatewaySessionStoreService.js';
import type { GatewaySessionService } from '../runtime/sessions/GatewaySessionService.js';
import type { GatewaySessionReadModelService } from '../runtime/sessions/GatewaySessionReadModelService.js';
import type { GatewaySessionToolsService } from '../runtime/sessions/GatewaySessionToolsService.js';
import type { ZavorthSessionToolsService } from '../runtime/sessions/ZavorthSessionToolsService.js';
import type { GatewayChannelRegistryService } from '../services/GatewayChannelRegistryService.js';
import type { GatewayChannelRouterService } from '../services/GatewayChannelRouterService.js';
import type { MemoryService } from '../services/MemoryService.js';
import type { ZavorthSessionPlaneService } from '../services/ZavorthSessionPlaneService.js';
import type { ZavorthMemoryPlaneService } from '../services/ZavorthMemoryPlaneService.js';
import type { ZavorthToolSurfaceService } from '../services/ZavorthToolSurfaceService.js';
import type { ZavorthGatewayService } from '../services/ZavorthGatewayService.js';
import type { SelfModificationCommandService } from '../services/SelfModificationCommandService.js';
import type { SharedSurfaceCommandService } from '../services/SharedSurfaceCommandService.js';
import type { InternalSurfaceApiService } from '../api/internal/InternalSurfaceApiService.js';
import type { ActorSqliteStore } from '../infrastructure/actors/ActorSqliteStore.js';
import type {
  ActorRegistryService,
  ActorAccessService,
  TriggerPolicyService,
  CouponService,
  ActorAuditService,
  ActorCommandDispatcher,
} from '../application/actors/index.js';
import type { CentralChannelRuntimeContract } from '../runtime/channel-core/CentralChannelRuntimeContract.js';

export type SurfaceRuntimeServiceBag = {
  readonly botGateway: BotGateway;
  readonly coreOrchestrator: CoreOrchestrator;
  readonly discordSurfacePolicyService: DiscordSurfacePolicyService;
  readonly runtimeDiagnosticsService: RuntimeDiagnosticsService;
  readonly gatewaySessionStoreService: GatewaySessionStoreService;
  readonly gatewaySessionService: GatewaySessionService;
  readonly gatewaySessionReadModelService: GatewaySessionReadModelService;
  readonly gatewaySessionToolsService: GatewaySessionToolsService;
  readonly sessionToolsService: ZavorthSessionToolsService;
  readonly gatewayChannelRegistryService: GatewayChannelRegistryService;
  readonly gatewayChannelRouterService: GatewayChannelRouterService;
  readonly memoryService: MemoryService;
  readonly sessionPlaneService: ZavorthSessionPlaneService;
  readonly memoryPlaneService: ZavorthMemoryPlaneService;
  readonly toolSurfaceService: ZavorthToolSurfaceService;
  readonly gatewayService: ZavorthGatewayService;
  readonly selfModificationCommandService: SelfModificationCommandService;
  readonly sharedSurfaceCommandService: SharedSurfaceCommandService;
  readonly internalSurfaceApiService: InternalSurfaceApiService;
  readonly actorSqliteStore: ActorSqliteStore;
  readonly actorRegistryService: ActorRegistryService;
  readonly actorAccessService: ActorAccessService;
  readonly triggerPolicyService: TriggerPolicyService;
  readonly couponService: CouponService;
  readonly actorAuditService: ActorAuditService;
  readonly actorCommandDispatcher: ActorCommandDispatcher;
  readonly centralChannelRuntime: CentralChannelRuntimeContract;
};

/**
 * Composition registers: every service the surface runtime composition creates
 * enters the DI container as it is built, so identity, resolution and teardown
 * live in one place. Creation stays imperative because construction order is
 * real; the container is the home, not a factory framework. Gateway instances
 * stay outside the container on purpose — process shutdown owns their
 * teardown through the channel boot boundary.
 */
export function registerSurfaceRuntimeServices(services: SurfaceRuntimeServiceBag): void {
  registerOnce(ServiceTokens.BotGateway, services.botGateway);
  registerOnce(ServiceTokens.CoreOrchestrator, services.coreOrchestrator);
  registerOnce(ServiceTokens.DiscordSurfacePolicyService, services.discordSurfacePolicyService);
  registerOnce(ServiceTokens.RuntimeDiagnosticsService, services.runtimeDiagnosticsService);
  registerOnce(ServiceTokens.GatewaySessionStoreService, services.gatewaySessionStoreService);
  registerOnce(ServiceTokens.GatewaySessionService, services.gatewaySessionService);
  registerOnce(ServiceTokens.GatewaySessionReadModelService, services.gatewaySessionReadModelService);
  registerOnce(ServiceTokens.GatewaySessionToolsService, services.gatewaySessionToolsService);
  registerOnce(ServiceTokens.ZavorthSessionToolsService, services.sessionToolsService);
  registerOnce(ServiceTokens.GatewayChannelRegistryService, services.gatewayChannelRegistryService);
  registerOnce(ServiceTokens.GatewayChannelRouterService, services.gatewayChannelRouterService);
  registerOnce(ServiceTokens.MemoryService, services.memoryService);
  registerOnce(ServiceTokens.ZavorthSessionPlaneService, services.sessionPlaneService);
  registerOnce(ServiceTokens.ZavorthMemoryPlaneService, services.memoryPlaneService);
  registerOnce(ServiceTokens.ZavorthToolSurfaceService, services.toolSurfaceService);
  registerOnce(ServiceTokens.ZavorthGatewayService, services.gatewayService);
  registerOnce(ServiceTokens.SelfModificationCommandService, services.selfModificationCommandService);
  registerOnce(ServiceTokens.SharedSurfaceCommandService, services.sharedSurfaceCommandService);
  registerOnce(ServiceTokens.InternalSurfaceApiService, services.internalSurfaceApiService);
  registerOnce(ServiceTokens.ActorRegistryService, services.actorRegistryService);
  registerOnce(ServiceTokens.ActorAccessService, services.actorAccessService);
  registerOnce(ServiceTokens.TriggerPolicyService, services.triggerPolicyService);
  registerOnce(ServiceTokens.CouponService, services.couponService);
  registerOnce(ServiceTokens.ActorAuditService, services.actorAuditService);
  registerOnce(ServiceTokens.ActorCommandDispatcher, services.actorCommandDispatcher);
  registerOnce(ServiceTokens.CentralChannelRuntime, services.centralChannelRuntime);

  if (!ServiceRegistry.has(ServiceTokens.ActorSqliteStore)) {
    ServiceRegistry.registerDisposable(
      ServiceTokens.ActorSqliteStore,
      services.actorSqliteStore,
      () => services.actorSqliteStore.close(),
    );
  }
}

function registerOnce<T>(token: ServiceToken<T>, instance: T): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.register(token, instance);
  }
}
