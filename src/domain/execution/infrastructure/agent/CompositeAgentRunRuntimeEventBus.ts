import type { AgentRunRuntimeEventBus, AgentRunRuntimeEventType } from './AgentRunServiceRuntimeContracts.js';

/**
 * CompositeAgentRunRuntimeEventBus — fans out emit calls to multiple subscriber buses.
 * Used to provide a single canonical event bus that reaches all registered subscribers.
 */
export class CompositeAgentRunRuntimeEventBus implements AgentRunRuntimeEventBus {
  private readonly buses: AgentRunRuntimeEventBus[];

  public constructor(buses: AgentRunRuntimeEventBus[] = []) {
    this.buses = buses;
  }

  public async emit(type: AgentRunRuntimeEventType, payload?: Record<string, unknown>): Promise<void> {
    await Promise.allSettled(this.buses.map((bus) => Promise.resolve(bus.emit(type, payload))));
  }

  public snapshot(): unknown {
    return this.buses.map((bus) => bus.snapshot?.());
  }

  /**
   * Subscribes a listener on every child bus that supports subscriptions.
   * Emit-only children are skipped - listeners hear everything emitted
   * through the composite as long as one capable child is attached.
   */
  public subscribe(listener: (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => void | Promise<void>): () => void {
    const unsubscribers: Array<() => void> = [];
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
