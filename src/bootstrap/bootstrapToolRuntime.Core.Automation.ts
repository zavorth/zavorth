import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthMacroTool } from '../tools/ZavorthMacroTool.js';
import { ZavorthPowerLockTool } from '../tools/ZavorthPowerLockTool.js';
import { ZavorthSchedulerTool } from '../tools/ZavorthSchedulerTool.js';
import { ZavorthCliToolsTool } from '../tools/ZavorthCliToolsTool.js';
import { ZavorthSelfRepairTool } from '../tools/ZavorthSelfRepairTool.js';
import { ZavorthDelegateTool } from '../tools/ZavorthDelegateTool.js';
import { ZavorthComputerUseTool } from '../tools/ZavorthComputerUseTool.js';

/**
 * Automation and delegation surfaces: macros, power locks, the governed
 * scheduler CLI, self-repair, delegation and computer use.
 */
export function registerCoreAutomationTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthMacroTool());
  toolRegistry.register(new ZavorthPowerLockTool());
  toolRegistry.register(new ZavorthSchedulerTool());
  toolRegistry.register(new ZavorthCliToolsTool());
  toolRegistry.register(new ZavorthSelfRepairTool());
  toolRegistry.register(new ZavorthDelegateTool());
  toolRegistry.register(new ZavorthComputerUseTool());
}