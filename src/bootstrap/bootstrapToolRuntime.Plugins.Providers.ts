import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ProviderNovitaTool } from '../domain/providers/infrastructure/adapters/ProviderNovitaTool.js';
import { ProviderReplicateTool } from '../domain/providers/infrastructure/adapters/ProviderReplicateTool.js';
import { ProviderHuggingFaceTool } from '../domain/providers/infrastructure/adapters/ProviderHuggingFaceTool.js';

export function registerPluginProviderTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ProviderNovitaTool());
  toolRegistry.register(new ProviderReplicateTool());
  toolRegistry.register(new ProviderHuggingFaceTool());
}
