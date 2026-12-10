import type { AgentRunRuntimeEventBus, AgentRunRuntimeEventType } from './AgentRunServiceRuntimeContracts.js';
import { logger } from '../../../../logger.js';

/**
 * CompositeAgentRunRuntimeEventBus — fans out emit calls to multiple subscriber buses.
 * Used to provide a single canonical event bus that reaches all registered subscribers.
 */
export class CompositeAgentRunRuntimeEventBus implements AgentRunRuntimeEventBus {
  private readonly buses: AgentRunRuntimeEventBus[];
  private readonly ownListeners = new Set<(type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>>();

  public constructor(buses: AgentRunRuntimeEventBus[] = []) {
    this.buses = buses;
  }

  public async emit(type: AgentRunRuntimeEventType, payload?: Record<string, unknown>): Promise<void> {
    for (const listener of this.ownListeners) {
      try {
        await listener(type, payload);
      } catch (error) { logger.debug('one listener failing must never affect others or the children', error); }
    }
    await Promise.allSettled(this.buses.map((bus) => Promise.resolve(bus.emit(type, payload))));
  }

  public snapshot(): unknown {
    return this.buses.map((bus) => bus.snapshot?.());
  }

  /**
   * Subscribes a listener that hears EVERYTHING emitted through this
   * composite - own listeners plus every child bus that also supports
   * subscriptions. Emit-only children are skipped for forwarding, but the
   * own registry guarantees listeners hear events even with zero capable
   * children attached.
   */
  public subscribe(listener: (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>): () => void {
    this.ownListeners.add(listener);
    const unsubscribers: Array<() => void> = [() => this.ownListeners.delete(listener)];
    for (const bus of this.buses) {
      const subscribe = (bus as AgentRunRuntimeEventBus & { subscribe?: unknown }).subscribe;
      if (typeof subscribe === 'function') {
        const off = (subscribe as (l: typeof listener) => (() => void) | void).call(bus, listener);
        if (typeof off === 'function') unsubscribers.push(off);
      }
    }
    return () => {
      for (const off of unsubscribers) off();
    };
  }

  public addBus(bus: AgentRunRuntimeEventBus): void {
    this.buses.push(bus);
  }
}
