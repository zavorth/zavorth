import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthExternalAgentTool } from '../domain/execution/infrastructure/tools/ZavorthExternalAgentTool.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import type { ZavorthExternalAgentGatewayService } from '../domain/execution/application/ZavorthExternalAgentGatewayService.js';

export function registerExternalAgentTools(toolRegistry: ToolRegistry): void {
  const gateway = resolveGateway();
  toolRegistry.register(
    new ZavorthExternalAgentTool({ gateway }),
    undefined,
  );
}

function resolveGateway(): ZavorthExternalAgentGatewayService | null {
  try {
    if (ServiceRegistry.has(ServiceTokens.ExternalAgentGateway)) {
      return ServiceRegistry.get(ServiceTokens.ExternalAgentGateway);
    }
  } catch {
    // Gateway not yet registered; tool will report unavailability.
  }
  return null;
}
