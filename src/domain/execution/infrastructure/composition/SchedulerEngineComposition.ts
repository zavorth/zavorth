import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';
import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { SchedulerRepository } from '../../../../shared/infrastructure/storage/SchedulerRepository.js';
import { SchedulerRunRepository } from '../../../../shared/infrastructure/storage/SchedulerRunRepository.js';
import { SchedulerGuardrailRepository } from '../../../../shared/infrastructure/storage/SchedulerGuardrailRepository.js';
import { globalResourceBudgetCoordinator } from '../../../../application/resources/ResourceBudgetCoordinatorService.js';
import { resolveProofLedgerOnce } from '../proof/ProofLedgerComposition.js';
import { ZavorthAutomationDeliveryService } from '../scheduler/ZavorthAutomationDeliveryService.js';
import { SchedulerService } from '../../application/services/SchedulerService.js';

/**
 * The ONE runtime-process scheduler engine. Each surface used to construct
 * its own SchedulerService ad hoc — every one of them a private instance over
 * the same SQLite store, so no surface saw another's ticks, listeners or run
 * history. The container token is the spine: first resolver wins, every
 * consumer (hub, channels, REST, agent tool) reads and dispatches through the
 * same instance, and the repository stays the single durable truth.
 *
 * The engine's brakes are wired here too: the shared resource budget
 * coordinator gates every scheduled dispatch, the durable guardrail store
 * keeps the kill switch and frozen scopes across restarts, and each brake
 * (dry-run, budget block, breaker, dead-letter, kill switch, freeze) lands
 * in the one proof ledger.
 */
export function resolveSchedulerEngineOnce(): SchedulerService {
  const existing = ServiceRegistry.has(ServiceTokens.SchedulerEngine)
    ? ServiceRegistry.get(ServiceTokens.SchedulerEngine)
    : null;

  if (existing) {
    return existing;
  }

  const db = Database.getInstanceSync();
  const engine = new SchedulerService(new SchedulerRepository(db), {
    deliveryService: new ZavorthAutomationDeliveryService(),
    runRecorder: new SchedulerRunRepository(db),
    budgetGate: globalResourceBudgetCoordinator,
    proofLedger: resolveProofLedgerOnce(),
    guardrailStore: new SchedulerGuardrailRepository(db),
  });

  ServiceRegistry.register(ServiceTokens.SchedulerEngine, engine);

  return engine;
}
