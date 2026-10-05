import { logger } from '../logger.js';
import { LLMRouterService } from '../services/plugins/LLMRouterService.js';
import { ContextCompressorService } from '../services/plugins/ContextCompressorService.js';
import { ReasoningEffortService } from '../services/plugins/ReasoningEffortService.js';
import { PromptCacheService } from '../services/plugins/PromptCacheService.js';
import { LLMSelfEditContextService } from '../services/plugins/LLMSelfEditContextService.js';
import { LLMModelSwitcherService } from '../services/plugins/LLMModelSwitcherService.js';
import { LLMDriftDetectorService } from '../services/plugins/LLMDriftDetectorService.js';
import { StreamingLLMService } from '../services/plugins/StreamingLLMService.js';
import { DynamicModelCatalogService } from '../services/providers/catalog/DynamicModelCatalogService.js';

export function createLLMRouterService(): LLMRouterService {
  const llmRouter = new LLMRouterService();
  const importedFromCatalog = llmRouter.importFromDynamicCatalog(
    DynamicModelCatalogService.loadCatalog(),
  );
  if (importedFromCatalog.imported > 0) {
    logger.info(
      `LLMRouter: imported ${importedFromCatalog.imported} model profile(s) from the dynamic catalog ` +
      `(${importedFromCatalog.skipped} already present).`,
    );
  }
  return llmRouter;
}

export function createContextCompressorService(): ContextCompressorService {
  return new ContextCompressorService();
}

export function createReasoningEffortService(): ReasoningEffortService {
  return new ReasoningEffortService();
}

export function createPromptCacheService(): PromptCacheService {
  return new PromptCacheService();
}

export function createLLMSelfEditContextService(): LLMSelfEditContextService {
  return new LLMSelfEditContextService();
}

export function createLLMModelSwitcherService(): LLMModelSwitcherService {
  return new LLMModelSwitcherService();
}

export function createLLMDriftDetectorService(): LLMDriftDetectorService {
  return new LLMDriftDetectorService();
}

export function createStreamingLLMService(): StreamingLLMService {
  return new StreamingLLMService();
}
