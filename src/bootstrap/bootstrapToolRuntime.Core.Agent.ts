import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { AgentManagerTool } from '../tools/AgentManagerTool.js';
import { CapabilityDiscoveryTool } from '../tools/CapabilityDiscoveryTool.js';
import { AgentConsensusTool, ConsensusWithFallbackTool } from '../tools/AgentConsensusTool.js';
import { AskUserTool, ReceiptAuditTool, CapabilityUpdateTool } from '../runtime/agent/tools/InquiryAgentTools.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { config as runtimeConfig } from '../config/index.js';

/**
 * Multi-agent coordination. Consensus and fallback share one resolved LLM
 * runtime, so the root is read once and handed to both.
 */
export function registerCoreAgentTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new AgentManagerTool());
  toolRegistry.register(new CapabilityDiscoveryTool());

  const consensusLlmRuntime = getRuntimeCompositionRoot('bootstrap').getLlmRuntimeService();
  toolRegistry.register(
    new AgentConsensusTool({
      llmRuntime: consensusLlmRuntime,
      projectRoot: runtimeConfig.projectRoot || process.cwd(),
    }),
  );
  toolRegistry.register(
    new ConsensusWithFallbackTool({
      llmRuntime: consensusLlmRuntime,
      projectRoot: runtimeConfig.projectRoot || process.cwd(),
    }),
  );

  toolRegistry.register(new AskUserTool(), undefined);
  toolRegistry.register(new ReceiptAuditTool(), undefined);
  toolRegistry.register(new CapabilityUpdateTool(), undefined);
}