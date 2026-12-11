/**
 * ChannelRuntimeEventBusPort — shared structural port for runtime event buses
 * consumed by channel transports.
 *
 * The channels domain owns only the SHAPE — every runtime event bus satisfying
 * this signature (the agent-run runtime bus, the channel progress bridge, or
 * a test double) can be injected into a channel. The channels domain never
 * imports the execution domain to obtain the concrete type (architecture
 * boundary rule) — the composition root binds the implementation.
 *
 * Strictly typed (Zero any) and English-First.
 */

export interface ChannelRuntimeEventBusPort {
  emit: (type: string, payload?: Record<string, unknown>) => void | Promise<void>;
}
