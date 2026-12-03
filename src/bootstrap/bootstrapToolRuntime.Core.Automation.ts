import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthMacroTool } from '../domain/ecosystem/tools/ZavorthMacroTool.js';
import { ZavorthPowerLockTool } from '../domain/ecosystem/tools/ZavorthPowerLockTool.js';
import { ZavorthSchedulerTool } from '../domain/ecosystem/tools/ZavorthSchedulerTool.js';
import { ZavorthCliToolsTool } from '../domain/ecosystem/tools/ZavorthCliToolsTool.js';
import { ZavorthSelfRepairTool } from '../domain/ecosystem/tools/ZavorthSelfRepairTool.js';
import { ZavorthDelegateTool } from '../domain/ecosystem/tools/ZavorthDelegateTool.js';
import { ZavorthComputerUseTool } from '../domain/ecosystem/tools/ZavorthComputerUseTool.js';
import { BrowserRuntimeTool } from '../domain/ecosystem/tools/BrowserRuntimeTool.js';
import { MeetingControlTool } from '../domain/ecosystem/tools/MeetingControlTool.js';

/**
 * Automation and delegation surfaces: macros, power locks, the governed
 * scheduler CLI, self-repair, delegation, computer use, the shared browser
 * runtime, and the canonical Meeting control surface.
 */
export function registerCoreAutomationTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthMacroTool());
  toolRegistry.register(new ZavorthPowerLockTool());
  toolRegistry.register(new ZavorthSchedulerTool());
  toolRegistry.register(new ZavorthCliToolsTool());
  toolRegistry.register(new ZavorthSelfRepairTool());
  toolRegistry.register(new ZavorthDelegateTool());
  toolRegistry.register(new ZavorthComputerUseTool());
  toolRegistry.register(new BrowserRuntimeTool());
  toolRegistry.register(new MeetingControlTool({
    workspacePath: process.env.ZAVORTH_PROJECT_ROOT || process.cwd(),
  }));
}