import path from 'node:path';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import {
  SessionContinuumService,
  resolveSessionContinuumStorePath,
} from '../domain/sessions/application/SessionContinuumService.js';
import { SessionSearchFts5Tool } from '../domain/ecosystem/tools/SessionSearchFts5Tool.js';
import { ZavorthSessionSearchTool } from '../domain/ecosystem/tools/ZavorthSessionSearchTool.js';
import { ZavorthMemoryGraphTool } from '../domain/ecosystem/tools/ZavorthMemoryGraphTool.js';
import { KanbanBoardTool } from '../domain/ecosystem/tools/KanbanBoardTool.js';
import { ZavorthToolAdapter } from '../domain/ecosystem/tools/ZavorthToolAdapter.js';
import { config as runtimeConfig } from '../shared/config/index.js';

/**
 * Session-continuum search. Both search tools share one continuum store, so
 * the store is constructed once here and handed to each tool.
 */
export function registerCoreSessionTools(toolRegistry: ToolRegistry): void {
  const sessionContinuum = new SessionContinuumService({
    storePath: resolveSessionContinuumStorePath(
      runtimeConfig.runtimeDir || path.join(runtimeConfig.projectRoot || process.cwd(), 'data', 'runtime'),
    ),
    stateDbPath: runtimeConfig.dbPath || null,
  });

  toolRegistry.register(new SessionSearchFts5Tool({ continuum: sessionContinuum }));
  toolRegistry.register(new ZavorthSessionSearchTool({ continuum: sessionContinuum }));
  toolRegistry.register(new ZavorthMemoryGraphTool());
  toolRegistry.register(
    new ZavorthToolAdapter(
      new KanbanBoardTool({
        storageFilePath: path.join(
          runtimeConfig.projectRoot || process.cwd(),
          '.zavorth',
          'kanban-board.json',
        ),
      }),
    ),
  );
}