import type * as http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  GatewayConversationError,
  type ConversationAuthContext,
} from '../application/GatewayConversationService.js';
import {
  requirePresenceStatus,
  type GatewayConversationRealtimeService,
} from '../application/GatewayConversationRealtimeService.js';
import {
  parseOptionalBoolean,
  parseOptionalMessageId,
  parseOptionalTimestamp,
  requireConversationId,
  requireMessageId,
} from './conversationRealtimeValidation.js';

export interface ConversationRealtimeSocketOptions {
  readonly realtime: GatewayConversationRealtimeService;
  readonly authenticate: (req: http.IncomingMessage, url: URL) => ConversationAuthContext | null;
  /** Presence becomes offline after this idle window. Defaults to 90 seconds. */
  readonly presenceTtlMs?: number;
  /** Sweep cadence for stale presence. Set to 0 to disable the timer. */
  readonly presenceSweepIntervalMs?: number;
}

export interface ConversationRealtimeSocketServer {
  readonly wss: WebSocketServer;
  handleUpgrade(req: http.IncomingMessage, socket: Parameters<WebSocketServer['handleUpgrade']>[1], head: Buffer): void;
  close(): Promise<void>;
}

const DEFAULT_PRESENCE_TTL_MS = 90_000;
const DEFAULT_PRESENCE_SWEEP_INTERVAL_MS = 30_000;

export function createConversationRealtimeSocketServer(
  options: ConversationRealtimeSocketOptions,
): ConversationRealtimeSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  const presenceTtlMs = options.presenceTtlMs ?? DEFAULT_PRESENCE_TTL_MS;
  const sweepIntervalMs = options.presenceSweepIntervalMs ?? DEFAULT_PRESENCE_SWEEP_INTERVAL_MS;

  let sweeper: NodeJS.Timeout | null = null;
  if (sweepIntervalMs > 0) {
    sweeper = setInterval(() => {
      try {
        options.realtime.expireAllStalePresence(presenceTtlMs);
      } catch {
        // A shutting-down host must not crash the process from the sweep timer.
      }
    }, sweepIntervalMs);
    sweeper.unref();
  }

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const ctx = options.authenticate(req, url);
    if (!ctx) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const send = (payload: Record<string, unknown>): void => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const deviceId = url.searchParams.get('deviceId')?.trim() || 'default-device';
    const subId = options.realtime.connect(ctx, (event) => {
      send({ type: 'event', event });
    });

    send({ type: 'ready', orgId: ctx.orgId, userId: ctx.userId, deviceId });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Record<string, unknown>;
        const action = String(msg.type ?? '');
        if (action === 'subscribe') {
          const conversationId = requireConversationId(msg.conversationId, 'conversationId');
          options.realtime.subscribeChannel(subId, conversationId);
          send({ type: 'subscribed', conversationId });
        } else if (action === 'unsubscribe') {
          const conversationId = requireConversationId(msg.conversationId, 'conversationId');
          options.realtime.unsubscribeChannel(subId, conversationId);
          send({ type: 'unsubscribed', conversationId });
        } else if (action === 'resume') {
          const sinceSeq =
            typeof msg.sinceSeq === 'number' && Number.isFinite(msg.sinceSeq) && msg.sinceSeq >= 0
              ? msg.sinceSeq
              : undefined;
          const resumed = options.realtime.resumeFromCursor(ctx, deviceId, sinceSeq);
          send({ type: 'resume', ...resumed });
        } else if (action === 'ack') {
          if (typeof msg.seq !== 'number' || !Number.isFinite(msg.seq) || msg.seq < 0) {
            throw new GatewayConversationError(
              'invalid_params',
              'seq must be a non-negative finite number.',
            );
          }
          const cursor = options.realtime.acknowledgeDeviceCursor(ctx, deviceId, msg.seq);
          send({ type: 'ack', cursor });
        } else if (action === 'heartbeat') {
          const presence = msg.status === undefined
            ? options.realtime.heartbeatPersonPresence(ctx)
            : options.realtime.setPersonPresence(ctx, requirePresenceStatus(msg.status));
          send({ type: 'presence', presence });
        } else if (action === 'presence.set') {
          const presence = options.realtime.setPersonPresence(
            ctx,
            requirePresenceStatus(msg.status),
          );
          send({ type: 'presence', presence });
        } else if (action === 'typing') {
          const conversationId = requireConversationId(msg.conversationId, 'conversationId');
          if (msg.active !== undefined && typeof msg.active !== 'boolean') {
            throw new GatewayConversationError('invalid_params', 'active must be a boolean.');
          }
          const threadId = parseOptionalMessageId(msg.threadId, 'threadId');
          options.realtime.setTyping(ctx, {
            conversationId,
            active: msg.active === true,
            ...(threadId ? { threadId } : {}),
          });
        } else if (action === 'read') {
          const conversationId = requireConversationId(msg.conversationId, 'conversationId');
          const muted = parseOptionalBoolean(msg.muted, 'muted');
          options.realtime.markChannelRead(ctx, {
            conversationId,
            lastReadMessageId: parseOptionalMessageId(msg.lastReadMessageId, 'lastReadMessageId'),
            lastReadAt: parseOptionalTimestamp(msg.lastReadAt, Date.now(), 'lastReadAt'),
            ...(muted !== undefined ? { muted } : {}),
          });
        } else if (action === 'thread.read') {
          const conversationId = requireConversationId(msg.conversationId, 'conversationId');
          const threadId = requireMessageId(msg.threadId, 'threadId');
          options.realtime.markThreadRead(ctx, {
            conversationId,
            threadId,
            lastReadMessageId: parseOptionalMessageId(msg.lastReadMessageId, 'lastReadMessageId'),
            lastReadAt: parseOptionalTimestamp(msg.lastReadAt, Date.now(), 'lastReadAt'),
          });
        } else if (action === 'snapshot') {
          send({ type: 'snapshot', state: options.realtime.getState(ctx) });
        } else {
          throw new GatewayConversationError(
            'invalid_params',
            `Unsupported realtime frame: ${action || '(empty)'}.`,
          );
        }
      } catch (error: unknown) {
        send({
          type: 'error',
          code: error instanceof GatewayConversationError ? error.code : 'invalid_params',
          message: error instanceof Error ? error.message : 'Invalid realtime frame.',
        });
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
      if (sweeper) {
        clearInterval(sweeper);
        sweeper = null;
      }
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
