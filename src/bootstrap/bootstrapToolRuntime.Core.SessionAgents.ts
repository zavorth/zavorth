import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import {
  SessionContinuumService,
  resolveSessionContinuumStorePath,
} from '../services/SessionContinuumService.js';
import { SessionSearchFts5Tool } from '../tools/SessionSearchFts5Tool.js';
import { ZavorthSessionSearchTool } from '../tools/ZavorthSessionSearchTool.js';
import { ZavorthMemoryGraphTool } from '../tools/ZavorthMemoryGraphTool.js';
import { AgentManagerTool } from '../tools/AgentManagerTool.js';
import { CapabilityDiscoveryTool } from '../tools/CapabilityDiscoveryTool.js';
import { AgentConsensusTool, ConsensusWithFallbackTool } from '../tools/AgentConsensusTool.js';
import { AskUserTool, ReceiptAuditTool, CapabilityUpdateTool } from '../runtime/agent/tools/InquiryAgentTools.js';
import { getRuntimeCompositionRoot } from '../runtime/agent/RuntimeCompositionRoot.js';
import { config as runtimeConfig } from '../config/index.js';

export function registerCoreSessionAgentTools(toolRegistry: ToolRegistry): void {
  const sessionContinuum = new SessionContinuumService({
    storePath: resolveSessionContinuumStorePath(
      runtimeConfig.runtimeDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'data', 'runtime'),
    ),
    stateDbPath: runtimeConfig.dbPath || null,
  });

  toolRegistry.register(new SessionSearchFts5Tool({ continuum: sessionContinuum }));
  toolRegistry.register(new ZavorthSessionSearchTool({ continuum: sessionContinuum }));
  toolRegistry.register(new ZavorthMemoryGraphTool());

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
