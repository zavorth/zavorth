import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { UserModelFactStore } from '../services/user-model/UserModelFactStore.js';
import { UserModelMnemosProceduralBridgeService } from '../services/user-model/UserModelMnemosProceduralBridgeService.js';
import { config as runtimeConfig } from '../config/index.js';
import { registerCoreWorkspaceTools } from './bootstrapToolRuntime.Core.Workspace.js';
import { registerCoreEnvironmentTools } from './bootstrapToolRuntime.Core.Environment.js';
import { registerCoreRecallTools } from './bootstrapToolRuntime.Core.Recall.js';
import { registerCoreAgentControlTools } from './bootstrapToolRuntime.Core.AgentControl.js';
import { registerCoreSessionAgentTools } from './bootstrapToolRuntime.Core.SessionAgents.js';
import { registerCoreSelfmodTools } from './bootstrapToolRuntime.Core.Selfmod.js';

export function createUserModelMnemosBridge(): UserModelMnemosProceduralBridgeService {
  const projectRoot = runtimeConfig.projectRoot || process.cwd();
  const factStore = new UserModelFactStore({
    dataDir: path.join(projectRoot, 'data', 'runtime', 'user-model'),
  });
  return new UserModelMnemosProceduralBridgeService({ factStore, projectRoot });
}

export function registerCoreTools(toolRegistry: ToolRegistry): void {
  registerCoreWorkspaceTools(toolRegistry);
  registerCoreEnvironmentTools(toolRegistry);
  registerCoreRecallTools(toolRegistry);
  registerCoreAgentControlTools(toolRegistry);
  registerCoreSessionAgentTools(toolRegistry);
  registerCoreSelfmodTools(toolRegistry);
}
