import { logger } from '../logger.js';
import { LLMRouterService } from '../domain/providers/infrastructure/adapters/LLMRouterService.js';
import { ContextCompressorService } from '../domain/execution/ContextCompressorService.js';
import { ReasoningEffortService } from '../domain/providers/infrastructure/adapters/ReasoningEffortService.js';
import { PromptCacheService } from '../domain/providers/infrastructure/adapters/PromptCacheService.js';
import { LLMSelfEditContextService } from '../domain/providers/infrastructure/adapters/LLMSelfEditContextService.js';
import { LLMModelSwitcherService } from '../domain/providers/infrastructure/adapters/LLMModelSwitcherService.js';
import { LLMDriftDetectorService } from '../domain/providers/infrastructure/adapters/LLMDriftDetectorService.js';
import { StreamingLLMService } from '../domain/providers/infrastructure/adapters/StreamingLLMService.js';
import { DynamicModelCatalogService } from '../domain/providers/catalog/DynamicModelCatalogService.js';

export function createLLMRouterService(): LLMRouterService {
  const llmRouter = new LLMRouterService();
  // Router profiles are catalog enrichment; boot must survive a fresh install
  // (or CI) where no models.json cache has been synced yet.
  const catalog = DynamicModelCatalogService.tryLoadCatalog();
  if (catalog) {
    const importedFromCatalog = llmRouter.importFromDynamicCatalog(catalog);
    if (importedFromCatalog.imported > 0) {
      logger.info(
        `LLMRouter: imported ${importedFromCatalog.imported} model profile(s) from the dynamic catalog ` +
        `(${importedFromCatalog.skipped} already present).`,
      );
    }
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
