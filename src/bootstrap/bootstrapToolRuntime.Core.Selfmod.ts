import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { SelfModificationCommandService } from '../services/SelfModificationCommandService.js';
import { registerSelfmodTools } from '../services/tools/SelfmodToolAdapter.js';

export function registerCoreSelfmodTools(toolRegistry: ToolRegistry): void {
  if (!ServiceRegistry.has(ServiceTokens.SelfModificationCommandService)) {
    ServiceRegistry.registerFactory(
      ServiceTokens.SelfModificationCommandService,
      () => new SelfModificationCommandService(),
    );
  }
  registerSelfmodTools(toolRegistry, {
    commandService: () => ServiceRegistry.get(ServiceTokens.SelfModificationCommandService),
  });
}
