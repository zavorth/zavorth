import type { AgentRunRuntimeEventBus } from '../../../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { swarmPlaneEventTopic } from '../../../domain/execution/infrastructure/SwarmPlaneEvents.js';
import type { SwarmPlaneEvent } from '../../../domain/execution/infrastructure/SwarmPlaneEvents.js';
import { logger } from '../../../logger.js';

/** Structural publish slice of the canonical runtime bus. */
type RuntimeBusEmitPort = {
  emit: (type: Parameters<AgentRunRuntimeEventBus['emit']>[0], payload?: Record<string, unknown>) => void | Promise<void>;
};

/**
 * Thin adapter from the plane's structural eventSink callback to the canonical
 * runtime bus publish API. The bus is resolved LAZILY per publish — the
 * resolveRuntimeBusPort discipline — so registration order can never sever
 * the connection: the runtime bus is registered by the surface runtime long
 * after the plane is constructed. An unavailable or failing bus is a loud
 * warn, never a mission failure.
 */
export class SwarmPlaneEventBusAdapter {
  private readonly resolveBus: () => RuntimeBusEmitPort | null;

  public constructor(resolveBus: () => RuntimeBusEmitPort | null) {
    this.resolveBus = resolveBus;
  }

  /** Publishes one lifecycle event under its canonical 'swarm.*' bus topic. */
  public publish(event: SwarmPlaneEvent): void {
    const bus = this.resolveBus();
    if (bus === null) {
      logger.warn('[SwarmPlaneEventBusAdapter] runtime bus unavailable when publishing a swarm plane event.', {
        kind: event.kind,
        runId: event.runId,
      });
      return;
    }
    const topic = swarmPlaneEventTopic(event);
    // The bus topic union enumerates the agent.* surface events today; the
    // companion publishes swarm.* topics through the same port with the same
    // narrow cast resolveRuntimeBusPort uses.
    void Promise.resolve(bus.emit(topic as Parameters<AgentRunRuntimeEventBus['emit']>[0], { ...event })).catch((error: unknown) => {
      logger.warn('[SwarmPlaneEventBusAdapter] runtime bus publish failed for a swarm plane event.', {
        topic,
        runId: event.runId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }
}
