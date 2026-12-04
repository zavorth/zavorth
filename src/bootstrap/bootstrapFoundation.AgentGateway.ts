import { config, findModelForProvider } from '../shared/config/index.js';
import { resolveOperationSelection } from '../domain/providers/application/services/ProviderOperationSelection.js';
import { ModelPickerContractService } from '../domain/providers/ProvidersFacade.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import {
  ZavorthAgentGateway,
  createDefaultAgentRunStore,
  createDefaultAgentWorkflowQueueStore,
} from '../domain/execution/infrastructure/agent/index.js';
import { ChannelProgressRuntimeBridgeService } from '../domain/channels/application/ChannelProgressRuntimeBridgeService.js';
import { ChatStreamRuntimeBridgeService } from '../domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.js';
import { LearnedKnowledgePlaneService } from '../domain/memory/learned-knowledge/index.js';
import type { ToolRuntimeService } from '../domain/ecosystem/tools/tools/ToolRuntimeService.js';
import { ArchitecturalGuardianService } from '../domain/execution/application/ArchitecturalGuardianService.js';
import { loadGuardianSettings } from '../shared/config/guardianGate.js';
import { DecisionCausalityService } from '../domain/memory/application/DecisionCausalityService.js';
import { loadCausalitySettings } from '../shared/config/causalityGate.js';
import { bindCoreControlRunCancellation } from './bootstrapToolRuntime.Core.Control.js';

/**
 * The Zavorth agent gateway: provider/model labels resolved from config,
 * the model picker contract, the composition-root LLM runtime, the default
 * run and workflow queue stores, the learned knowledge plane, the
 * channel progress runtime bridge and the real-time chat stream bridge
 * on the gateway's event bus.
 */
/**
 * Resolves the default text model label through the central provider
 * operation system — never hardcodes a vendor. Falls back to any configured
 * model, then to the provider's declared default.
 */
function resolveDefaultTextModelLabel(): string {
  try {
    const selection = resolveOperationSelection('text');
    return selection.modelId || findModelForProvider(selection.providerId) || '';
  } catch {
    return config.AIGatewayModel || config.openRouterModel || config.geminiModel || config.openaiModel || '';
  }
}

export function createFoundationAgentGateway(toolRuntime: ToolRuntimeService): ZavorthAgentGateway {
  const guardianSettings = loadGuardianSettings(config.projectRoot);
  const guardian = new ArchitecturalGuardianService({
    settings: guardianSettings,
    workspaceRoot: config.projectRoot,
  });

  const causalitySettings = loadCausalitySettings(config.projectRoot);
  const causality = new DecisionCausalityService({
    settings: causalitySettings,
    workspaceRoot: config.projectRoot,
  });

  const agentGateway = new ZavorthAgentGateway({
    defaultProviderLabel: config.llmProvider || 'Zavorth',
    defaultModelLabel:
      resolveDefaultTextModelLabel() ||
      'current model',
    modelPickerContractService: new ModelPickerContractService(),
    llmRuntime: getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService(),
    toolRuntime,
    guardian,
    causality,
    runStore: createDefaultAgentRunStore(),
    workflowQueueStore: createDefaultAgentWorkflowQueueStore(),
    learnedKnowledgePlaneService: new LearnedKnowledgePlaneService({ projectRoot: config.projectRoot }),
  });
  bindCoreControlRunCancellation((input) => agentGateway.cancelRun(input.runId, input));
  agentGateway.addRuntimeEventBus(new ChannelProgressRuntimeBridgeService());
  agentGateway.addRuntimeEventBus(new ChatStreamRuntimeBridgeService());
  return agentGateway;
}
