import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { SelfModificationCommandService } from '../domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { registerSelfmodTools } from '../domain/ecosystem/tools/tools/SelfmodToolAdapter.js';

/**
 * Self-modification surface. The command service is registered as a lazy factory
 * so a second boot does not rebuild an already-registered instance.
 */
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