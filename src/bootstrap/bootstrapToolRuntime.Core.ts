import path from 'node:path';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { UserModelFactStore } from '../domain/memory/user-model/UserModelFactStore.js';
import { UserModelMnemosProceduralBridgeService } from '../domain/memory/user-model/UserModelMnemosProceduralBridgeService.js';
import { config as runtimeConfig } from '../shared/config/index.js';
import { registerCoreWorkspaceTools } from './bootstrapToolRuntime.Core.Workspace.js';
import { registerCoreEnvironmentTools, type CoreEnvironmentToolsOptions } from './bootstrapToolRuntime.Core.Environment.js';
import { registerCoreRecallTools } from './bootstrapToolRuntime.Core.Recall.js';
import { registerCoreAutomationTools } from './bootstrapToolRuntime.Core.Automation.js';
import { registerCoreSessionTools } from './bootstrapToolRuntime.Core.Session.js';
import { registerCoreAgentTools } from './bootstrapToolRuntime.Core.Agent.js';
import { registerCoreSelfmodTools } from './bootstrapToolRuntime.Core.Selfmod.js';
import { registerCoreControlTools } from './bootstrapToolRuntime.Core.Control.js';

export function createUserModelMnemosBridge(): UserModelMnemosProceduralBridgeService {
  const projectRoot = runtimeConfig.projectRoot || process.cwd();
  const factStore = new UserModelFactStore({
    dataDir: path.join(projectRoot, 'data', 'runtime', 'user-model'),
  });
  return new UserModelMnemosProceduralBridgeService({ factStore, projectRoot });
}

export function registerCoreTools(
  toolRegistry: ToolRegistry,
  options?: CoreEnvironmentToolsOptions,
): void {
  registerCoreWorkspaceTools(toolRegistry);
  registerCoreEnvironmentTools(toolRegistry, options);
  registerCoreRecallTools(toolRegistry);
  registerCoreAutomationTools(toolRegistry);
  registerCoreSessionTools(toolRegistry);
  registerCoreAgentTools(toolRegistry);
  registerCoreSelfmodTools(toolRegistry);
  registerCoreControlTools(toolRegistry);
}