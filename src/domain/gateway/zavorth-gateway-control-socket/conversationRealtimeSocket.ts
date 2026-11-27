import type * as http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ConversationId, MessageId, PresenceStatus } from '../../../../packages/gateway-client-core/src/protocol.js';
import type { ConversationAuthContext } from '../application/GatewayConversationService.js';
import type { GatewayConversationRealtimeService } from '../application/GatewayConversationRealtimeService.js';

export interface ConversationRealtimeSocketOptions {
  readonly realtime: GatewayConversationRealtimeService;
  readonly authenticate: (req: http.IncomingMessage, url: URL) => ConversationAuthContext | null;
}

export interface ConversationRealtimeSocketServer {
  readonly wss: WebSocketServer;
  handleUpgrade(req: http.IncomingMessage, socket: Parameters<WebSocketServer['handleUpgrade']>[1], head: Buffer): void;
  close(): Promise<void>;
}

export function createConversationRealtimeSocketServer(
  options: ConversationRealtimeSocketOptions,
): ConversationRealtimeSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const ctx = options.authenticate(req, url);
    if (!ctx) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const deviceId = url.searchParams.get('deviceId')?.trim() || 'default-device';
    const subId = options.realtime.connect(ctx, (event) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'event', event }));
      }
    });

    ws.send(JSON.stringify({ type: 'ready', orgId: ctx.orgId, userId: ctx.userId, deviceId }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        const action = String(msg.type ?? '');
        if (action === 'subscribe' && typeof msg.conversationId === 'string') {
          options.realtime.subscribeChannel(subId, msg.conversationId as ConversationId);
          ws.send(JSON.stringify({ type: 'subscribed', conversationId: msg.conversationId }));
        } else if (action === 'unsubscribe' && typeof msg.conversationId === 'string') {
          options.realtime.unsubscribeChannel(subId, msg.conversationId as ConversationId);
        } else if (action === 'resume') {
          const sinceSeq = typeof msg.sinceSeq === 'number' ? msg.sinceSeq : undefined;
          const resumed = options.realtime.resumeFromCursor(ctx, deviceId, sinceSeq);
          ws.send(JSON.stringify({ type: 'resume', ...resumed }));
        } else if (action === 'ack' && typeof msg.seq === 'number') {
          const cursor = options.realtime.acknowledgeDeviceCursor(ctx, deviceId, msg.seq);
          ws.send(JSON.stringify({ type: 'ack', cursor }));
        } else if (action === 'heartbeat') {
          const status = (typeof msg.status === 'string' ? msg.status : 'online') as PresenceStatus;
          options.realtime.setPersonPresence(ctx, status);
        } else if (action === 'typing' && typeof msg.conversationId === 'string') {
          options.realtime.setTyping(ctx, {
            conversationId: msg.conversationId as ConversationId,
            active: msg.active === true,
            threadId: typeof msg.threadId === 'string' ? (msg.threadId as MessageId) : null,
          });
        } else if (action === 'read' && typeof msg.conversationId === 'string') {
          options.realtime.markChannelRead(ctx, {
            conversationId: msg.conversationId as ConversationId,
            lastReadMessageId: typeof msg.lastReadMessageId === 'string' ? (msg.lastReadMessageId as MessageId) : null,
            lastReadAt: typeof msg.lastReadAt === 'number' ? msg.lastReadAt : Date.now(),
          });
        }
      } catch (error: unknown) {
        ws.send(JSON.stringify({
          type: 'error',
          message: error instanceof Error ? error.message : 'Invalid realtime frame.',
        }));
      }
    });

    ws.on('close', () => {
      options.realtime.disconnect(subId);
    });
  });

  return {
    wss,
    handleUpgrade(req, socket, head) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    },
    close() {
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
