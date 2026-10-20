import { config, getModelForProvider } from '../config/index.js';
import { ModelPickerContractService } from '../domain/providers/index.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import {
  ZavorthAgentGateway,
  createDefaultAgentRunStore,
  createDefaultAgentWorkflowQueueStore,
} from '../runtime/agent/index.js';
import { ChannelProgressRuntimeBridgeService } from '../services/ChannelProgressRuntimeBridgeService.js';
import { ChatStreamRuntimeBridgeService } from '../domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.js';
import { LearnedKnowledgePlaneService } from '../services/learned-knowledge/index.js';
import type { ToolRuntimeService } from '../services/tools/ToolRuntimeService.js';

/**
 * Display-only model label. A provider without a declared default must not
 * abort gateway construction; the label degrades to "current model" while the
 * actual selection path still fails closed with MODEL_REQUIRED.
 */
function resolveFallbackModelLabel(providerId: string): string {
  try {
    return getModelForProvider(providerId) || 'current model';
  } catch (error: unknown) {
    if (error && typeof error === 'object' && (error as { code?: unknown }).code === 'MODEL_REQUIRED') {
      return 'current model';
    }
    throw error;
  }
}

/**
 * The Zavorth agent gateway: provider/model labels resolved from config,
 * the model picker contract, the composition-root LLM runtime, the default
 * run and workflow queue stores, the learned knowledge plane, the
 * channel progress runtime bridge and the real-time chat stream bridge
 * on the gateway's event bus.
 */
export function createFoundationAgentGateway(toolRuntime: ToolRuntimeService): ZavorthAgentGateway {
  const configuredModelLabel =
    config.geminiModel ||
    config.openaiModel ||
    config.AIGatewayModel ||
    config.openRouterModel;
  const defaultModelLabel = configuredModelLabel || resolveFallbackModelLabel(config.llmProvider || 'gemini');
  const agentGateway = new ZavorthAgentGateway({
    defaultProviderLabel: config.llmProvider || 'Zavorth',
    defaultModelLabel,
    modelPickerContractService: new ModelPickerContractService(),
    llmRuntime: getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService(),
    toolRuntime,
    runStore: createDefaultAgentRunStore(),
    workflowQueueStore: createDefaultAgentWorkflowQueueStore(),
    learnedKnowledgePlaneService: new LearnedKnowledgePlaneService({ projectRoot: config.projectRoot }),
  });
  agentGateway.addRuntimeEventBus(new ChannelProgressRuntimeBridgeService());
  agentGateway.addRuntimeEventBus(new ChatStreamRuntimeBridgeService());
  return agentGateway;
}
