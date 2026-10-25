import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthProviderConnectTool } from '../domain/providers/infrastructure/tools/ZavorthProviderConnectTool.js';

export function registerProviderConnectTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthProviderConnectTool(), undefined);
}
