import { logger } from '../../../../../logger.js';
import {
  SYSTEM_LIFECYCLE_EVENT_KEYS,
  getSystemLifecycleBus,
  type SystemLifecycleBus,
} from '../../../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { GatewayEventBus } from './GatewayEventBus.js';

export function attachSystemLifecycleGatewayBridge(
  gatewayBus: GatewayEventBus,
  lifecycleBus: SystemLifecycleBus = getSystemLifecycleBus(),
): () => void {
  const disposers = SYSTEM_LIFECYCLE_EVENT_KEYS.map((event) =>
    lifecycleBus.on(event, async (payload) => {
      try {
        await gatewayBus.emit({ type: 'system_lifecycle', lifecycleEvent: event, payload });
      } catch (error: unknown) {
        logger.warn(`[SystemLifecycleGatewayBridge] Failed to forward lifecycle event "${event}":`, error);
      }
    }),
  );

  return () => {
    for (const dispose of disposers) {
      dispose();
    }
  };
}
