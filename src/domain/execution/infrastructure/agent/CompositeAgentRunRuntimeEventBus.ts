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

  public addBus(bus: AgentRunRuntimeEventBus): void {
    this.buses.push(bus);
  }
}
