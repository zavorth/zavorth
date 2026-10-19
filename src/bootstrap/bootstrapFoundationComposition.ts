import type { BootstrapFoundation } from './bootstrapTypes.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens, type ServiceToken } from './ServiceTokens.js';
import { CompositeAgentRunRuntimeEventBus } from '../domain/execution/infrastructure/agent/CompositeAgentRunRuntimeEventBus.js';

/**
 * The foundation lives in the container: the boot registers the composed
 * foundation and its operator-critical services so downstream consumers and
 * light boot tests resolve them as tokens instead of reaching into the
 * bootstrap module. A container-provided foundation (pre-registered fakes)
 * skips the heavy real construction entirely.
 */
export function registerBootstrapFoundationServices(foundation: BootstrapFoundation): void {
  registerOnce(ServiceTokens.FoundationBootstrap, foundation);
  registerOnce(ServiceTokens.FoundationLogRepository, foundation.logRepo);
  registerOnce(ServiceTokens.FoundationTaskManager, foundation.taskManager);
  registerOnce(ServiceTokens.FoundationMcpRuntimeService, foundation.mcpRuntime);
  registerOnce(ServiceTokens.FoundationMcpCapabilityControlPlaneService, foundation.mcpCapabilityControlPlaneService);
  registerOnce(ServiceTokens.FoundationLegacyUnifiedGateway, foundation.legacyUnifiedGateway);
  registerOnce(ServiceTokens.FoundationAgentGateway, foundation.agentGateway);
  // Register composite event bus for PrismUI streaming (fans out to all registered subscriber buses)
  const compositeBus = new CompositeAgentRunRuntimeEventBus();
  for (const bus of foundation.agentGateway.getRuntimeEventBuses()) {
    if (bus) {
      compositeBus.addBus(bus);
    }
  }
  registerOnce(ServiceTokens.AgentRunRuntimeEventBus, compositeBus);
}

/**
 * Container-first foundation resolution: returns the registered foundation
 * or null so the boot falls back to the real construction path.
 */
export function resolveBootstrapFoundationFromContainer(): BootstrapFoundation | null {
  return ServiceRegistry.has(ServiceTokens.FoundationBootstrap)
    ? ServiceRegistry.get(ServiceTokens.FoundationBootstrap)
    : null;
}

function registerOnce<T>(token: ServiceToken<T>, instance: T): void {
  if (!ServiceRegistry.has(token)) {
    ServiceRegistry.register(token, instance);
  }
}
