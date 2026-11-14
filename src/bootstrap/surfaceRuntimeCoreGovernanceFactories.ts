/**
 * Core surface runtime governance factories.
 *
 * Registers the Discord surface policy, the unified middleware governance
 * chain and the persistent approval policy service. Split out of the
 * governance orchestrator so each composition root stays within its wiring
 * ceiling while the registration order is preserved.
 */

import { ServiceRegistry, type ServiceFactory } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { config } from '../shared/config/index.js';
import { DiscordSurfacePolicyService } from '../domain/channels/application/DiscordSurfacePolicyService.js';
import { ZavorthMiddlewareChainService } from '../application/middleware/ZavorthMiddlewareChainService.js';
import { ZavorthPersistentApprovalPolicyService } from '../domain/governance/infrastructure/policy/ZavorthPersistentApprovalPolicyService.js';
import type { ActorRegistryService } from '../application/actors/ActorRegistryService.js';
import { CHANNEL_IDS } from '../domain/channels/catalog/ChannelIdentifiers.js';
;

export function registerSurfaceRuntimeCoreGovernanceFactories(): void {
  registerOnce(ServiceTokens.DiscordSurfacePolicyService, () =>
    new DiscordSurfacePolicyService());

  // Unified middleware governance chain. Services consult it at phase
  // boundaries (pre_tool_call, post_inference, render); handlers registered
  // under this token can deny, timeout, or audit without modifying consumer
  // code. See ZavorthMiddlewareChainService + MiddlewareChainContract.
  registerOnce(ServiceTokens.MiddlewareChainService, () =>
    new ZavorthMiddlewareChainService());

  // Persistent approval policies (standing grants + break-glass consent
  // challenges). The owner verifier wires the isOwnerOnSurface gate so
  // challenges resolve out-of-the-box on every surface; Telegram owner-role
  // users are ensured in the actor store on first use (idempotent upsert).
  registerOnce(ServiceTokens.PersistentApprovalPolicyService, (resolver) => {
    ensureTelegramOwnerActors(resolver.get(ServiceTokens.ActorRegistryService));
    return new ZavorthPersistentApprovalPolicyService({
      ownerVerifier: resolver.get(ServiceTokens.ActorAccessService),
    });
  });
}

function ensureTelegramOwnerActors(actorRegistry: ActorRegistryService): void {
  const rolesByUser = config.telegramUserRoles ?? {};
  for (const [userId, roles] of Object.entries(rolesByUser)) {
    if (roles.includes('owner')) {
      actorRegistry.registerOwner({ surface: CHANNEL_IDS.telegram, platformActorRef: userId });
    }
  }
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}
