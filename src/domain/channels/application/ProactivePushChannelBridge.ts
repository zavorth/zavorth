import {
  getSharedProactivePushService,
  type IProactivePushAdapter,
  type ProactivePushEvent,
  type ProactivePushNotificationService,
} from './ProactivePushNotificationService.js';

export interface OutboundCapableChannelGateway {
  readonly id?: string;
  readonly channelId?: string;
  readonly platform?: string;
  readonly isConnected?: () => boolean;
  readonly sendMessage?: (recipient: string, text: string) => Promise<unknown>;
  readonly sendOutbound?: (payload: {
    readonly recipient: string;
    readonly text: string;
    readonly metadata?: Readonly<Record<string, unknown>>;
  }) => Promise<unknown>;
}

export interface ChannelGatewayRegistryLike {
  readonly listGateways: () => readonly OutboundCapableChannelGateway[];
}

export interface ProactivePushChannelBridgeOptions {
  readonly registry: ChannelGatewayRegistryLike;
  readonly resolveRecipient?: (channelId: string, event: ProactivePushEvent) => string | null;
  readonly service?: ProactivePushNotificationService;
}

function resolveGatewayId(gw: OutboundCapableChannelGateway, index: number): string {
  return (gw.id || gw.channelId || gw.platform || `channel-${index}`).trim();
}

function formatProactivePushMessage(event: ProactivePushEvent): string {
  const prefix = event.kind === 'approval.required' ? '[Approval Required]' : '[Turn Completed]';
  return `${prefix} ${event.title}\n${event.body}`.trim();
}

/**
 * Dynamically bridges every outbound-capable gateway registered in ChannelGatewayRegistry
 * into ProactivePushNotificationService without hardcoding any channel names or vendors.
 */
export function attachProactivePushToChannelRegistry(
  options: ProactivePushChannelBridgeOptions,
): () => void {
  const targetService = options.service ?? getSharedProactivePushService();
  const resolveRecipient = options.resolveRecipient ?? (() => 'operator');

  const dynamicMeshAdapter: IProactivePushAdapter = {
    id: 'channel-gateway-mesh',
    isAvailable: () => {
      const gateways = options.registry.listGateways();
      return gateways.some((gw) => {
        const connected = typeof gw.isConnected === 'function' ? gw.isConnected() : true;
        return connected && (typeof gw.sendOutbound === 'function' || typeof gw.sendMessage === 'function');
      });
    },
    send: async (event: ProactivePushEvent): Promise<void> => {
      const gateways = options.registry.listGateways();
      const messageText = formatProactivePushMessage(event);
      const errors: string[] = [];
      let deliveredCount = 0;

      await Promise.all(
        gateways.map(async (gw, index) => {
          const connected = typeof gw.isConnected === 'function' ? gw.isConnected() : true;
          if (!connected) return;
          if (typeof gw.sendOutbound !== 'function' && typeof gw.sendMessage !== 'function') return;

          const channelId = resolveGatewayId(gw, index);
          const recipient = resolveRecipient(channelId, event);
          if (!recipient) return;

          try {
            if (typeof gw.sendOutbound === 'function') {
              await gw.sendOutbound({
                recipient,
                text: messageText,
                metadata: {
                  kind: event.kind,
                  sessionId: event.sessionId,
                  approvalId: event.approvalId,
                },
              });
            } else if (typeof gw.sendMessage === 'function') {
              await gw.sendMessage(recipient, messageText);
            }
            deliveredCount += 1;
          } catch (err: unknown) {
            errors.push(`${channelId}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }),
      );

      if (deliveredCount === 0 && errors.length > 0) {
        throw new Error(`All channel mesh deliveries failed (${errors.join('; ')})`);
      }
    },
  };

  return targetService.registerAdapter(dynamicMeshAdapter);
}
