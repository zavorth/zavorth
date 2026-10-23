import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { ExecutionApprovalTokens } from './executionApprovalTokens.js';
import { CompanionVigilanceService } from '../domain/companion/application/services/CompanionVigilanceService.js';
import { DailyBriefService } from '../domain/companion/application/services/DailyBriefService.js';
import { ConversationCoordinatorService } from '../domain/companion/application/services/ConversationCoordinatorService.js';
import { SwarmScalePlaneService } from '../domain/execution/infrastructure/SwarmScalePlaneService.js';
import type { SwarmScaleLlmRuntimePort } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { CanonicalCompanionApprovalAdapter } from '../infrastructure/companion/adapters/CanonicalCompanionApprovalAdapter.js';
import { RuntimeLlmPortAdapter } from '../infrastructure/companion/adapters/RuntimeLlmPortAdapter.js';
import { RuntimeBusListenerAdapter } from '../infrastructure/companion/adapters/RuntimeBusListenerAdapter.js';
import { ChannelBriefDeliveryAdapter } from '../infrastructure/companion/adapters/ChannelBriefDeliveryAdapter.js';
import { SwarmScalePlanePortAdapter } from '../infrastructure/companion/adapters/SwarmScalePlanePortAdapter.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { logger } from '../logger.js';

export const CompanionServiceTokens = {
  CompanionVigilanceService: {
    id: Symbol.for('zavorth.CompanionVigilanceService'),
    description: 'CompanionVigilanceService',
  } as ServiceToken<CompanionVigilanceService>,
  DailyBriefService: {
    id: Symbol.for('zavorth.DailyBriefService'),
    description: 'DailyBriefService',
  } as ServiceToken<DailyBriefService>,
  ConversationCoordinatorService: {
    id: Symbol.for('zavorth.ConversationCoordinatorService'),
    description: 'ConversationCoordinatorService',
  } as ServiceToken<ConversationCoordinatorService>,
};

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

    const approval = ServiceRegistry.has(ExecutionApprovalTokens.ProactivePermissionLedger)
      && ServiceRegistry.has(ExecutionApprovalTokens.PendingExecutionStore)
      ? new CanonicalCompanionApprovalAdapter({
          permissionLedger: ServiceRegistry.get(ExecutionApprovalTokens.ProactivePermissionLedger),
          pendingExecutions: ServiceRegistry.get(ExecutionApprovalTokens.PendingExecutionStore),
        })
      : null;

    if (!approval) {
      logger.warn('[Companion] Canonical approval instances are not registered yet; "ask" insights will downgrade to "tell" until the control surface publishes them.');
    }

    return new CompanionVigilanceService({
      llm,
      approval,
      eventBus,
    });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.DailyBriefService, () => {
    const bus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;

    const busListener = bus
      ? new RuntimeBusListenerAdapter(bus as never)
      : { onEvent: () => () => {} };

    const eventBus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;

    let llm: RuntimeLlmPortAdapter | null = null;
    try {
      const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
      llm = new RuntimeLlmPortAdapter(llmRuntime as never);
    } catch (error: unknown) {
      logger.warn('[Companion] LLM runtime unavailable at composition; brief will use factual list.', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const delivery = new ChannelBriefDeliveryAdapter({
      send: async (channel: string, text: string) => {
        logger.info('[Companion] Brief delivered to channel', { channel, textLength: text.length });
      },
    });

    return new DailyBriefService({
      busListener,
      llm,
      eventBus,
      delivery,
      targetChannel: 'telegram',
    });
  });

  ServiceRegistry.registerOnce(CompanionServiceTokens.ConversationCoordinatorService, () => {
    const eventBus = ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null;

    const llmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
    const swarmLlmRuntime: SwarmScaleLlmRuntimePort = {
      chatDetailed: (messages, tools, options) => llmRuntime.chatDetailed(messages, tools, options),
    };

    const swarmPlane = new SwarmScalePlaneService({
      llmRuntime: swarmLlmRuntime,
    });

    return new ConversationCoordinatorService({
      swarmPlane: new SwarmScalePlanePortAdapter(swarmPlane),
      eventBus,
      defaults: { desiredAgents: 3, maxAgents: 8, maxSteps: 120, maxConcurrency: 3 },
    });
  });
}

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
      });
    });
  });

  if (ServiceRegistry.has(CompanionServiceTokens.DailyBriefService)) {
    const brief = ServiceRegistry.get(CompanionServiceTokens.DailyBriefService);
    brief.start();
    scheduler.registerTickListener(() => {
      void brief.runDailyBrief().catch((error: unknown) => {
        logger.error('[Companion] Daily brief failed; the next scheduler tick will retry.', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    });
  }

  logger.info('[Companion] Vigilance and brief cycles attached to scheduler ticks (self-throttled).');
}
