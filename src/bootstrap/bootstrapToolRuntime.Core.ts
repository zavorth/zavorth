import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { registerCoreWorkspaceTools } from './bootstrapToolRuntime.Core.Workspace.js';
import { registerCoreEnvironmentTools } from './bootstrapToolRuntime.Core.Environment.js';
import { registerCoreRecallTools } from './bootstrapToolRuntime.Core.Recall.js';
import { registerCoreAutomationTools } from './bootstrapToolRuntime.Core.Automation.js';
import { registerCoreSessionTools } from './bootstrapToolRuntime.Core.Session.js';
import { registerCoreAgentTools } from './bootstrapToolRuntime.Core.Agent.js';
import { registerCoreSelfmodTools } from './bootstrapToolRuntime.Core.Selfmod.js';
import { registerCoreControlTools } from './bootstrapToolRuntime.Core.Control.js';
import { createUserModelMnemosBridge } from './bootstrapToolRuntime.Core.UserModel.js';

export { createUserModelMnemosBridge };

export function registerCoreTools(toolRegistry: ToolRegistry): void {
  registerCoreWorkspaceTools(toolRegistry);
  registerCoreEnvironmentTools(toolRegistry);
  registerCoreRecallTools(toolRegistry);
  registerCoreAutomationTools(toolRegistry);
  registerCoreSessionTools(toolRegistry);
  registerCoreAgentTools(toolRegistry);
  registerCoreSelfmodTools(toolRegistry);
  registerCoreControlTools(toolRegistry);
}
