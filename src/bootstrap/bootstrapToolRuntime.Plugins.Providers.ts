import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ProviderNovitaTool } from "../domain/providers/infrastructure/llm/ProviderNovitaTool.js";
import { ProviderReplicateTool } from "../domain/providers/infrastructure/llm/ProviderReplicateTool.js";
import { ProviderHuggingFaceTool } from "../domain/providers/infrastructure/llm/ProviderHuggingFaceTool.js";

export function registerPluginProviderTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ProviderNovitaTool());
  toolRegistry.register(new ProviderReplicateTool());
  toolRegistry.register(new ProviderHuggingFaceTool());
}
