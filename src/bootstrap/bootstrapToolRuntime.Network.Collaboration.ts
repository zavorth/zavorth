import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { NodeMeshTool } from '../tools/NodeMeshTool.js';
import { KanbanTool } from '../tools/KanbanTool.js';
import { MultiBackendTerminalTool } from '../tools/MultiBackendTerminalTool.js';
import { EmailTool } from '../tools/EmailTool.js';
import { CalendarTool } from '../tools/CalendarTool.js';
import { DatabaseQueryTool } from '../tools/DatabaseQueryTool.js';
import { DesignExportUploadTool } from '../tools/DesignExportUploadTool.js';

export function registerNetworkCollaborationTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new NodeMeshTool());
  toolRegistry.register(new KanbanTool());
  toolRegistry.register(new MultiBackendTerminalTool());
  toolRegistry.register(new EmailTool());
  toolRegistry.register(new CalendarTool());
  toolRegistry.register(new DatabaseQueryTool());
  toolRegistry.register(new DesignExportUploadTool());
}
