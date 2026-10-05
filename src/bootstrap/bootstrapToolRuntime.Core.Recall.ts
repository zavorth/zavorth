import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ConversationRecallTool } from '../tools/ConversationRecallTool.js';
import { KnowledgeRecallTool } from '../tools/KnowledgeRecallTool.js';
import { RememberFactTool } from '../tools/RememberFactTool.js';
import { config as runtimeConfig } from '../config/index.js';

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
}