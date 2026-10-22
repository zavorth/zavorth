import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { CompanionVigilanceService } from '../domain/companion/application/services/CompanionVigilanceService.js';
import { EchoCompanionApprovalAdapter } from '../infrastructure/companion/adapters/EchoCompanionApprovalAdapter.js';
import { RuntimeLlmPortAdapter } from '../infrastructure/companion/adapters/RuntimeLlmPortAdapter.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { logger } from '../logger.js';

/**
 * Companion bounded-context composition (F0).
 *
 * Tokens live here instead of ServiceTokens.ts so the companion context owns
 * its own registration surface without colliding with parallel lanes editing
 * the shared token file. Semantics match the canonical token pattern.
 */
export const CompanionServiceTokens = {
  CompanionVigilanceService: {
    id: Symbol.for('zavorth.CompanionVigilanceService'),
    description: 'CompanionVigilanceService',
  } as ServiceToken<CompanionVigilanceService>,
};

/** Registers the companion vigilance service in the IoC container (idempotent). */
export function registerCompanionServices(): void {
  ServiceRegistry.registerOnce(CompanionServiceTokens.CompanionVigilanceService, () => {
    let llm: RuntimeLlmPortAdapter | null = null;
    try {
      const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
      llm = new RuntimeLlmPortAdapter(llmRuntime as never);
    } catch (error: unknown) {
      logger.warn('[Companion] LLM runtime unavailable at composition; vigilance cycles will fail fast until a provider is configured.', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const eventBus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;

    return new CompanionVigilanceService({
      llm,
      approval: new EchoCompanionApprovalAdapter(),
      eventBus,
    });
  });
}

/**
 * Attaches the vigilance cycle to the existing scheduler tick (no new timer).
 * The service self-throttles; infrastructure failures are logged and the next
 * tick retries. Called after the surface runtime composition, when the
 * scheduler engine is present in the container.
 */
export function attachCompanionToScheduler(): void {
  if (!ServiceRegistry.has(CompanionServiceTokens.CompanionVigilanceService)) {
    logger.warn('[Companion] CompanionVigilanceService is not registered; scheduler attachment skipped.');
    return;
  }
  if (!ServiceRegistry.has(ServiceTokens.SchedulerEngine)) {
    logger.warn('[Companion] SchedulerEngine is not registered; vigilance cycle will not run automatically.');
    return;
  }

  const vigilance = ServiceRegistry.get(CompanionServiceTokens.CompanionVigilanceService);
  const scheduler = ServiceRegistry.get(ServiceTokens.SchedulerEngine);

  scheduler.registerTickListener(() => {
    void vigilance.runVigilanceCycle().catch((error: unknown) => {
      logger.error('[Companion] Vigilance cycle failed; the next scheduler tick will retry.', {
        error: error instanceof Error ? error.message : String(error),
        code: error instanceof Error && 'code' in error ? String((error as { code: unknown }).code) : 'UNKNOWN',
      });
    });
  });

  logger.info('[Companion] Vigilance cycle attached to scheduler ticks (self-throttled).');
}
