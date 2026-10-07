import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import {
  SessionContinuumService,
  resolveSessionContinuumStorePath,
} from '../services/SessionContinuumService.js';
import { SessionSearchFts5Tool } from '../tools/SessionSearchFts5Tool.js';
import { ZavorthSessionSearchTool } from '../tools/ZavorthSessionSearchTool.js';
import { ZavorthMemoryGraphTool } from '../tools/ZavorthMemoryGraphTool.js';
import { config as runtimeConfig } from '../config/index.js';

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
}