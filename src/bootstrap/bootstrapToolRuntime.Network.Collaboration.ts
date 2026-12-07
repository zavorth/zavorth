import path from 'node:path';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { NodeMeshTool } from '../domain/ecosystem/tools/NodeMeshTool.js';
import { DevicePairingTool } from '../domain/ecosystem/tools/DevicePairingTool.js';
import { KanbanTool } from '../domain/ecosystem/tools/KanbanTool.js';
import { MultiBackendTerminalTool } from '../domain/ecosystem/tools/MultiBackendTerminalTool.js';
import { EmailTool } from '../domain/ecosystem/tools/EmailTool.js';
import { CalendarTool } from '../domain/ecosystem/tools/CalendarTool.js';
import { DatabaseQueryTool } from '../domain/ecosystem/tools/DatabaseQueryTool.js';
import { DesignExportUploadTool } from '../domain/ecosystem/tools/DesignExportUploadTool.js';
import { ZavorthForgeTool } from '../domain/ecosystem/tools/ZavorthForgeTool.js';
import { AgentCommunicationsTool } from '../domain/ecosystem/tools/AgentCommunicationsTool.js';
import {
  AgentCommunicationsHub,
  JsonFileAgentIdentityStore,
} from '../domain/agent-communications/index.js';

export function registerNetworkCollaborationTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new NodeMeshTool());
  toolRegistry.register(new DevicePairingTool());
  toolRegistry.register(new KanbanTool());
  toolRegistry.register(new MultiBackendTerminalTool());
  toolRegistry.register(new EmailTool());
  toolRegistry.register(new CalendarTool());
  toolRegistry.register(new DatabaseQueryTool());
  toolRegistry.register(new DesignExportUploadTool());
  toolRegistry.register(new ZavorthForgeTool());
  const commsStore = new JsonFileAgentIdentityStore(
    path.join(process.cwd(), '.zavorth', 'agent-communications.json'),
  );
  toolRegistry.register(new AgentCommunicationsTool({ hub: new AgentCommunicationsHub(commsStore) }));
}
