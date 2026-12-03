import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ProviderNovitaTool } from '../domain/providers/infrastructure/adapters/ProviderNovitaTool.js';
import { ProviderReplicateTool } from '../domain/providers/infrastructure/adapters/ProviderReplicateTool.js';
import { ProviderHuggingFaceTool } from '../domain/providers/infrastructure/adapters/ProviderHuggingFaceTool.js';
import { ProviderAuthorTool } from '../domain/ecosystem/tool-runtime/tools/providers/ProviderAuthorTool.js';
import { ZavorthToolAdapter } from '../domain/ecosystem/tools/ZavorthToolAdapter.js';

export function registerPluginProviderTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ProviderNovitaTool());
  toolRegistry.register(new ProviderReplicateTool());
  toolRegistry.register(new ProviderHuggingFaceTool());
  // Agent-facing authoring capability: the IZavorthTool contract returns a
  // structured result, so it is bridged through the canonical adapter that
  // both exposes the Zod schema to the LLM and serializes the result.
  toolRegistry.register(new ZavorthToolAdapter(new ProviderAuthorTool()));
}
