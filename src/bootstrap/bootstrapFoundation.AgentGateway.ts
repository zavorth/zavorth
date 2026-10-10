import { config, getModelForProvider } from '../config/index.js';
import { ModelPickerContractService } from '../domain/providers/index.js';
import { GEMINI_PROVIDER_ID } from '../providers/ids.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import {
  ZavorthAgentGateway,
  createDefaultAgentRunStore,
  createDefaultAgentWorkflowQueueStore,
} from '../runtime/agent/index.js';
import { ChannelProgressRuntimeBridgeService } from '../services/ChannelProgressRuntimeBridgeService.js';
import { ChatStreamRuntimeBridgeService } from '../services/ChatStreamRuntimeBridgeService.js';
import { LearnedKnowledgePlaneService } from '../services/learned-knowledge/index.js';
import type { ToolRuntimeService } from '../services/tools/ToolRuntimeService.js';

/**
 * The Zavorth agent gateway: provider/model labels resolved from config,
 * the model picker contract, the composition-root LLM runtime, the default
 * run and workflow queue stores, the learned knowledge plane, the
 * channel progress runtime bridge and the real-time chat stream bridge
 * on the gateway's event bus.
 */
export function createFoundationAgentGateway(toolRuntime: ToolRuntimeService): ZavorthAgentGateway {
  const agentGateway = new ZavorthAgentGateway({
    defaultProviderLabel: config.llmProvider || 'Zavorth',
    defaultModelLabel:
      config.geminiModel ||
      config.openaiModel ||
      config.AIGatewayModel ||
      config.openRouterModel ||
      getModelForProvider(config.llmProvider || GEMINI_PROVIDER_ID) ||
      'current model',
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
