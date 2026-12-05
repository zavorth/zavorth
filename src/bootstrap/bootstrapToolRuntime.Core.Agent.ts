import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { AgentManagerTool } from '../domain/ecosystem/tools/AgentManagerTool.js';
import { AvatarSetTool } from '../domain/ecosystem/tools/AvatarSetTool.js';
import { BotManageTool } from '../domain/ecosystem/tools/BotManageTool.js';
import { CapabilityDiscoveryTool } from '../domain/ecosystem/tools/CapabilityDiscoveryTool.js';
import { ActivateCapabilitiesTool } from '../domain/ecosystem/tools/ActivateCapabilitiesTool.js';
import { AgentConsensusTool, ConsensusWithFallbackTool } from '../domain/ecosystem/tools/AgentConsensusTool.js';
import { AskUserTool, ReceiptAuditTool, CapabilityUpdateTool } from '../shared/runtime/agent/tools/InquiryAgentTools.js';
import { UpdateStepsTool } from '../domain/ecosystem/tools/UpdateStepsTool.js';
import { OrgCommandTool } from '../domain/ecosystem/organization/application/services/OrgCommandTool.js';
import { getRuntimeCompositionRoot } from '../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { NaturalCapabilityDiscoveryService } from '../domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import { config as runtimeConfig } from '../shared/config/index.js';

/**
 * Multi-agent coordination. Consensus and fallback share one resolved LLM
 * runtime, so the root is read once and handed to both.
 */
export function registerCoreAgentTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new AgentManagerTool());
  toolRegistry.register(new BotManageTool());
  toolRegistry.register(new CapabilityDiscoveryTool());

  // Assistant avatar write path (ADR-054). The agent proposes and previews
  // the avatar; this tool is the only thing that persists it, through the same
  // persona service the UI uses. It never generates an image itself.
  toolRegistry.register(new AvatarSetTool(), undefined);

  // Mid-turn semantic capability activation meta-tool. The discovery service is
  // the canonical NaturalCapabilityDiscoveryService (offline deterministic
  // embedder by default); the registered adapter is the runtime-facing half of
  // the circuit closed in AgentRunToolCallRepair.handleActivateCapabilitiesCall,
  // which materializes activated tools for the next native round.
  toolRegistry.register(
    new ActivateCapabilitiesTool(new NaturalCapabilityDiscoveryService()),
    undefined,
  );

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
  toolRegistry.register(new UpdateStepsTool(), undefined);

  // Register /org slash commands as an agentic meta-tool for LLM function calling
  toolRegistry.register(new OrgCommandTool(), undefined);
}