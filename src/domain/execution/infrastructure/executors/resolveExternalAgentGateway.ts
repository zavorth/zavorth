/**
 * Shared resolver for the External Agent Gateway from the ServiceRegistry.
 * Every consumer that needs to instantiate gateway-backed executors imports
 * this — no duplicate resolver logic scattered across files.
 */
import { ServiceRegistry } from '../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../bootstrap/ServiceTokens.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../services/ZavorthExternalAgentGatewayService.js';

export function resolveExternalAgentGateway(): ZavorthExternalAgentGatewayService | null {
  try {
    if (ServiceRegistry.has(ServiceTokens.ExternalAgentGateway)) {
      return ServiceRegistry.get(ServiceTokens.ExternalAgentGateway);
    }
  } catch {
    return null;
  }
  return null;
}
