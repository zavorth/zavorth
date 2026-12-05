import path from 'node:path';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ConversationRecallTool } from '../domain/ecosystem/tools/ConversationRecallTool.js';
import { KnowledgeRecallTool } from '../domain/ecosystem/tools/KnowledgeRecallTool.js';
import { LoadCapabilityToolsTool } from '../domain/ecosystem/tools/LoadCapabilityToolsTool.js';
import { RememberFactTool } from '../domain/ecosystem/tools/RememberFactTool.js';
import { config as runtimeConfig } from '../shared/config/index.js';

/**
 * Recall and durable-memory tools. They share a project-root and runtime-dir
 * resolution, so the resolution stays in this module rather than being repeated.
 */
export function registerCoreRecallTools(toolRegistry: ToolRegistry): void {
  const projectRoot = runtimeConfig.projectRoot || process.cwd();
  const runtimeDir = runtimeConfig.runtimeDir || path.join(projectRoot, 'data', 'runtime');

  toolRegistry.register(
    new ConversationRecallTool({
      projectRoot,
      runtimeDir,
      dbPath: runtimeConfig.dbPath || null,
    }),
  );
  toolRegistry.register(new KnowledgeRecallTool({ projectRoot }));
  toolRegistry.register(
    new RememberFactTool({ projectRoot }),
    {
      toolName: 'remember_fact',
      surface: 'native-tool',
      capabilities: ['memory'],
      defaultRisk: 'review',
      requiresConfirmation: true,
      description: 'Explicitly remembers durable facts in user model store',
    },
  );
  toolRegistry.register(
    new LoadCapabilityToolsTool(toolRegistry),
    {
      toolName: 'load_capability_tools',
      surface: 'native-tool',
      capabilities: ['configuration'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      description: 'Loads deferred MCP, plugin, skill, and tool schemas on demand',
    },
  );
}