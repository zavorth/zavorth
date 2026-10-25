import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ProviderNovitaTool } from '../services/plugins/ProviderNovitaTool.js';
import { ProviderReplicateTool } from '../services/plugins/ProviderReplicateTool.js';
import { ProviderHuggingFaceTool } from '../services/plugins/ProviderHuggingFaceTool.js';

export function registerPluginProviderTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ProviderNovitaTool());
  toolRegistry.register(new ProviderReplicateTool());
  toolRegistry.register(new ProviderHuggingFaceTool());
}
