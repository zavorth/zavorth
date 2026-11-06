import type { RuntimeCompositionService } from '../domain/infrastructure/application/RuntimeCompositionService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import {
  createContextEngineRuntime,
  wireLegacyUnifiedGatewayAgentCallback,
  type ContextEngineRuntime,
} from './bootstrapContextEngine.js';

/**
 * Context engine + Cognitive Firewall wiring: discovers dynamic skills and
 * tools, starts the context engine and the legacy unified gateway adapter,
 * and connects the legacy gateway's agent callback to the freshly composed
 * tool runtime.
 */
export function wireFoundationContextEngine(services: {
  logRepo: LogRepository;
  runtimeComposition: RuntimeCompositionService;
}): ContextEngineRuntime {
  const { logRepo, runtimeComposition } = services;
  const contextEngineRuntime = createContextEngineRuntime(logRepo);
  wireLegacyUnifiedGatewayAgentCallback({
    logRepo,
    contextEngine: contextEngineRuntime.contextEngine,
    legacyUnifiedGateway: contextEngineRuntime.legacyUnifiedGateway,
    runtimeComposition,
    sessionAnchorService: contextEngineRuntime.sessionAnchorService,
    cognitiveScopeEvaluator: contextEngineRuntime.cognitiveScopeEvaluator,
  });
  logRepo.log(
    'info',
    'Bootstrap',
    `Cognitive Firewall active: ${contextEngineRuntime.skillLoadResult.totalSkills} skills, ${contextEngineRuntime.skillLoadResult.totalTools} tools discovered.`,
  );
  return contextEngineRuntime;
}
