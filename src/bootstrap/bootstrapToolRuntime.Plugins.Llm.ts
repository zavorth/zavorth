import { logger } from '../logger.js';
import { LLMRouterService } from "../domain/providers/infrastructure/llm/LLMRouterService.js";
import { ContextCompressorService } from '../services/plugins/ContextCompressorService.js';
import { ReasoningEffortService } from "../domain/providers/infrastructure/llm/ReasoningEffortService.js";
import { PromptCacheService } from "../domain/providers/infrastructure/llm/PromptCacheService.js";
import { LLMSelfEditContextService } from "../domain/providers/infrastructure/llm/LLMSelfEditContextService.js";
import { LLMModelSwitcherService } from "../domain/providers/infrastructure/llm/LLMModelSwitcherService.js";
import { LLMDriftDetectorService } from "../domain/providers/infrastructure/llm/LLMDriftDetectorService.js";
import { StreamingLLMService } from "../domain/providers/infrastructure/llm/StreamingLLMService.js";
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
