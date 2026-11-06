import type { RuntimeCompositionService } from '../domain/infrastructure/application/RuntimeCompositionService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import {
  createContextEngineRuntime,
  wireUnifiedGatewayAgentCallback,
  type ContextEngineRuntime,
} from './bootstrapContextEngine.js';

/**
 * Context engine + Cognitive Firewall wiring: discovers dynamic skills and
 * tools, starts the context engine and the unified gateway adapter,
 * and connects the gateway's agent callback to the freshly composed
 * tool runtime.
 */
export function wireFoundationContextEngine(services: {
  logRepo: LogRepository;
  runtimeComposition: RuntimeCompositionService;
}): ContextEngineRuntime {
  const { logRepo, runtimeComposition } = services;
  const contextEngineRuntime = createContextEngineRuntime(logRepo);
  wireUnifiedGatewayAgentCallback({
    logRepo,
    contextEngine: contextEngineRuntime.contextEngine,
    unifiedGateway: contextEngineRuntime.unifiedGateway,
    runtimeComposition,
    sessionAnchorService: contextEngineRuntime.sessionAnchorService,
  });
  logRepo.log(
    'info',
    'Bootstrap',
    `Cognitive Firewall active: ${contextEngineRuntime.skillLoadResult.totalSkills} skills, ${contextEngineRuntime.skillLoadResult.totalTools} tools discovered.`,
  );
  return contextEngineRuntime;
}
