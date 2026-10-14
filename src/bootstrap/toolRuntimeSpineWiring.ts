/**
 * Wave-command memory wiring (Nota 26 inversion).
 *
 * Single composition point for the memory consolidation port bound to the
 * builtin wave commands: constructs the canonical memory consolidator over
 * the shared knowledge-graph store and binds it to the wave-command
 * catalog. Both the tool-runtime and the autonomy bootstrap call this one
 * helper instead of wiring the graph store themselves.
 */

import path from 'node:path';

import { ToolHookPipelineService } from '../domain/ecosystem/infrastructure/tools/ToolHookPipelineService.js';
import { ZavorthMemoryConsolidator } from '../services/ZavorthMemoryConsolidator.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { setPluginOsHookPipeline } from '../domain/ecosystem/infrastructure/plugins/PluginOsHookPipelineAccess.js';
import { bindWaveCommandMemoryConsolidator } from '../domain/execution/infrastructure/commands/BuiltinWaveCommandDescriptors.js';
import { AutonomousMemoryConsolidationService } from '../domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { getSharedKnowledgeGraphStore } from '../domain/memory/infrastructure/graph/SharedKnowledgeGraphStore.js';

/**
 * Binds the memory consolidation port used by builtin wave commands.
 * Mirrors the consolidator's default projectRoot resolution (`process.cwd()`);
 * the knowledge-graph store is shared per-directory because it dumps the
 * whole graph on every save — all in-process writers must share one instance.
 */
export function wireWaveCommandMemory(): void {
  const memoryProjectRoot = process.cwd();
  bindWaveCommandMemoryConsolidator(new AutonomousMemoryConsolidationService({
    projectRoot: memoryProjectRoot,
    graphStore: getSharedKnowledgeGraphStore(path.join(memoryProjectRoot, '.zavorth', 'memory')),
  }));
}

/**
 * Creates the tool-hook spine: the hook pipeline registered in the service
 * registry, the plugin-OS hook surface, and the memory consolidator that
 * observes tool calls. Returns the pipeline for executor wiring.
 */
export function wireToolHookSpine(): ToolHookPipelineService {
  const hookPipelineService = new ToolHookPipelineService();
  if (!ServiceRegistry.has(ServiceTokens.ToolHookPipelineService)) {
    ServiceRegistry.registerDisposable(ServiceTokens.ToolHookPipelineService, hookPipelineService);
  }
  try {
    setPluginOsHookPipeline(hookPipelineService);
  } catch {
    /* optional plugin OS hook surface */
  }
  const memoryConsolidator = new ZavorthMemoryConsolidator(hookPipelineService);
  memoryConsolidator.register();
  return hookPipelineService;
}
