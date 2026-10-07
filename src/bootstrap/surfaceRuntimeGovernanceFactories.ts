import { ServiceRegistry, type ServiceFactory } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { config } from '../config/index.js';
import { logger } from '../logger.js';
import { DiscordSurfacePolicyService } from '../services/DiscordSurfacePolicyService.js';
import { ZavorthMiddlewareChainService } from '../application/middleware/ZavorthMiddlewareChainService.js';
import { ZavorthPersistentApprovalPolicyService } from '../services/ZavorthPersistentApprovalPolicyService.js';
import { DistributedRelayControlService } from '../services/distributed/DistributedRelayControlService.js';
import { DistributedRelayConfigStore } from '../services/distributed/DistributedRelayConfigStore.js';
import { buildRelayDecisionProofEvent } from '../services/distributed/DistributedRelayProofEvents.js';
import { parseRelayAllowedHosts } from '../contracts/middleware/ZavorthDistributedInterceptorContract.js';
import { resolveProofLedgerOnce } from '../services/proof/ProofLedgerComposition.js';
import type { ActorRegistryService } from '../application/actors/index.js';

export function registerSurfaceRuntimeGovernanceFactories(): void {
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

  // Distributed interceptor relay control: persists the fleet endpoint in
  // SQLite and re-attaches an enabled relay to the chain at every boot.
  // Activation and disposal are owner-gated (isOwnerOnSurface). Every dispatch
  // emits a receipt into the proof ledger (SOC-2 posture), and the fleet host
  // may be restricted via ZAVORTH_RELAY_ALLOWED_HOSTS when configured.
  registerOnce(ServiceTokens.DistributedRelayControlService, (resolver) =>
    new DistributedRelayControlService({
      store: DistributedRelayConfigStore.getDefaultStore(),
      chain: resolver.get(ServiceTokens.MiddlewareChainService),
      ownerVerifier: resolver.get(ServiceTokens.ActorAccessService),
      allowedHosts: parseRelayAllowedHosts(process.env.ZAVORTH_RELAY_ALLOWED_HOSTS),
      receiptSink: (receipt) => {
        try {
          resolveProofLedgerOnce().append(buildRelayDecisionProofEvent(receipt));
        } catch (error: unknown) {
          logger.warn(
            `[distributed-relay] proof receipt append failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
    }));

  // Plug-and-play boot: an enabled relay connection is re-attached to the
  // middleware chain from its persisted configuration with no manual step.
  ServiceRegistry.get(ServiceTokens.DistributedRelayControlService).restoreFromPersistence();
}

function ensureTelegramOwnerActors(actorRegistry: ActorRegistryService): void {
  const rolesByUser = config.telegramUserRoles ?? {};
  for (const [userId, roles] of Object.entries(rolesByUser)) {
    if (roles.includes('owner')) {
      actorRegistry.registerOwner({ surface: 'telegram', platformActorRef: userId });
    }
  }
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}
