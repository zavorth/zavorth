import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthExternalAgentTool } from '../domain/execution/infrastructure/tools/ZavorthExternalAgentTool.js';
import { getSharedExternalAgentDiscoveryComposition } from '../domain/execution/application/ExternalAgentDiscoveryCompositionRoot.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import type { ZavorthExternalAgentGatewayService } from '../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { logger } from '../logger.js';

export function registerExternalAgentTools(toolRegistry: ToolRegistry): void {
  const gateway = resolveGateway();
  toolRegistry.register(
    new ZavorthExternalAgentTool({ gateway }),
    undefined,
  );
  try {
    getSharedExternalAgentDiscoveryComposition({ projectRoot: process.cwd() });
  } catch (error: unknown) {
    logger.warn('[BOOT] ExternalAgentDiscoveryCompositionRoot skipped:', error);
  }
}

function resolveGateway(): ZavorthExternalAgentGatewayService | null {
  try {
    if (ServiceRegistry.has(ServiceTokens.ExternalAgentGateway)) {
      return ServiceRegistry.get(ServiceTokens.ExternalAgentGateway);
    }
  } catch (error) { logger.debug('Gateway not yet registered; tool will report unavailability.', error); }
  return null;
}
