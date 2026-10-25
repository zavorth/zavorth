/**
 * Distributed interceptor relay governance factories.
 *
 * Registers the relay control service and re-attaches an enabled relay to
 * the middleware chain from its persisted configuration at every boot.
 * Split out of the governance orchestrator so each composition root stays
 * within its wiring ceiling; the caller runs this after the core governance
 * registrations, preserving the original wiring order.
 */

import { ServiceRegistry, type ServiceFactory } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { logger } from '../logger.js';
import { DistributedRelayControlService } from '../infrastructure/distributed/DistributedRelayControlService.js';
import { DistributedRelayConfigStore } from '../infrastructure/distributed/DistributedRelayConfigStore.js';
import { buildRelayDecisionProofEvent } from '../infrastructure/distributed/DistributedRelayProofEvents.js';
import { parseRelayAllowedHosts } from '../contracts/middleware/ZavorthDistributedInterceptorContract.js';
import { resolveProofLedgerOnce } from '../../src/domain/execution/infrastructure/proof/ProofLedgerComposition.js';

export function registerSurfaceRuntimeDistributedRelayFactories(): void {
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
  // Non-blocking: in a fully composed container the restore always runs; in
  // partial compositions (tests registering a subset of tokens) the boot
  // restore degrades to a warning instead of breaking registration,
  // keeping factory registration lazy and idempotent.
  try {
    ServiceRegistry.get(ServiceTokens.DistributedRelayControlService).restoreFromPersistence();
  } catch (error: unknown) {
    logger.warn(
      `[distributed-relay] boot restore skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function registerOnce<T>(token: ServiceToken<T>, factory: ServiceFactory<T>): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.registerFactory(token, factory);
  }
}
