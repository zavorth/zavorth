import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthMacroTool } from '../tools/ZavorthMacroTool.js';
import { ZavorthPowerLockTool } from '../tools/ZavorthPowerLockTool.js';
import { ZavorthSchedulerTool } from '../tools/ZavorthSchedulerTool.js';
import { ZavorthCliToolsTool } from '../tools/ZavorthCliToolsTool.js';
import { ZavorthSelfRepairTool } from '../tools/ZavorthSelfRepairTool.js';
import { TaskPlaneService } from '../services/TaskPlaneService.js';
import { bindAutonomySchedulePlane } from '../services/AutonomySchedulePlane.js';
import { ZavorthCronSchedulerTool } from '../tools/ZavorthCronSchedulerTool.js';
import { ZavorthDelegateTool } from '../tools/ZavorthDelegateTool.js';
import { ZavorthComputerUseTool } from '../tools/ZavorthComputerUseTool.js';
import { config as runtimeConfig } from '../config/index.js';

export function registerCoreAgentControlTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthMacroTool());
  toolRegistry.register(new ZavorthPowerLockTool());
  toolRegistry.register(new ZavorthSchedulerTool());
  toolRegistry.register(new ZavorthCliToolsTool());
  toolRegistry.register(new ZavorthSelfRepairTool());

  {
    const runtimeDir =
      runtimeConfig.runtimeDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'data', 'runtime');
    const taskPlane = new TaskPlaneService({
      storePath: path.join(runtimeDir, 'task-plane.json'),
      stateDbPath: runtimeConfig.dbPath || null,
    });
    const schedulePlane = bindAutonomySchedulePlane({
      runtimeDir,
      taskPlane,
    });
    toolRegistry.register(
      new ZavorthCronSchedulerTool({
        plane: schedulePlane,
        taskPlane,
        runtimeDir,
      }),
    );
  }

  toolRegistry.register(new ZavorthDelegateTool());
  toolRegistry.register(new ZavorthComputerUseTool());
}
