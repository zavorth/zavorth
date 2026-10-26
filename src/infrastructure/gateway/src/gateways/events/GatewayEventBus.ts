import { PublicSseEvent } from '../../../../../contracts/public/events/sse.js';
import { PublicWsMessage } from '../../../../../contracts/public/ws/ws.js';
import type { SystemLifecycleEventKey } from '../../../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

export type InternalGatewayEvent =
  | { type: 'gateway_starting' }
  | { type: 'gateway_ready'; uptime: number }
  | { type: 'channel_registered'; channelId: string }
  | { type: 'session_routed'; sessionId: string; channelId: string }
  | { type: 'client_connected'; connectionId: string; transport: 'sse' | 'ws' }
  | {
      type: 'acp_generic_channel_frame';
      channelId: 'acp-generic';
      receiptId: string;
      status: string;
      sessionId: string;
      reachesExecutor: boolean;
    };

export type GatewayEvent =
  | InternalGatewayEvent
  | { type: 'public_sse'; payload: PublicSseEvent }
  | { type: 'public_ws'; payload: PublicWsMessage }
  | { type: 'system_lifecycle'; lifecycleEvent: SystemLifecycleEventKey; payload: unknown };

type EventHandler = (event: GatewayEvent) => void | Promise<void>;

export class GatewayEventBus {
  private readonly handlers: Map<string, Set<EventHandler>> = new Map();

  public subscribe(eventType: string, handler: EventHandler): void {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, new Set());
    }
    this.handlers.get(eventType)!.add(handler);
  }

  public unsubscribe(eventType: string, handler: EventHandler): void {
    const handlers = this.handlers.get(eventType);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  public async emit(event: GatewayEvent): Promise<void> {
    const eventType = event.type;
    const handlers = this.handlers.get(eventType);

    if (handlers) {
      const promises = Array.from(handlers).map((handler) => handler(event));
      await Promise.allSettled(promises);
    }
  }
}
