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
import { logger } from '../../../logger.js';

export interface ConversationRealtimeSocketOptions {
  readonly realtime: GatewayConversationRealtimeService;
  readonly authenticate: (req: http.IncomingMessage, url: URL) => ConversationAuthContext | null;
  /** Presence becomes offline after this idle window. Defaults to 90 seconds. */
  readonly presenceTtlMs?: number;
  /** Sweep cadence for stale presence. Set to 0 to disable the timer. */
  readonly presenceSweepIntervalMs?: number;
  /** Maximum size of a single inbound frame. Defaults to 1 MiB. */
  readonly maxPayloadBytes?: number;
  /** Inbound frames allowed per connection per minute. Set to 0 to disable. */
  readonly messageRateLimitPerMinute?: number;
  /** Ping cadence for stale-connection detection. Set to 0 to disable. */
  readonly pingIntervalMs?: number;
}

export interface ConversationRealtimeSocketServer {
  readonly wss: WebSocketServer;
  handleUpgrade(req: http.IncomingMessage, socket: Parameters<WebSocketServer['handleUpgrade']>[1], head: Buffer): void;
  close(): Promise<void>;
}

const DEFAULT_PRESENCE_TTL_MS = 90_000;
const DEFAULT_PRESENCE_SWEEP_INTERVAL_MS = 30_000;
const DEFAULT_MAX_PAYLOAD_BYTES = 1024 * 1024;
const DEFAULT_MESSAGE_RATE_LIMIT_PER_MINUTE = 600;
const DEFAULT_PING_INTERVAL_MS = 30_000;

export function createConversationRealtimeSocketServer(
  options: ConversationRealtimeSocketOptions,
): ConversationRealtimeSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: options.maxPayloadBytes ?? DEFAULT_MAX_PAYLOAD_BYTES,
  });
  const presenceTtlMs = options.presenceTtlMs ?? DEFAULT_PRESENCE_TTL_MS;
  const sweepIntervalMs = options.presenceSweepIntervalMs ?? DEFAULT_PRESENCE_SWEEP_INTERVAL_MS;
  const rateLimit = options.messageRateLimitPerMinute ?? DEFAULT_MESSAGE_RATE_LIMIT_PER_MINUTE;
  const pingIntervalMs = options.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;
  const alive = new WeakSet<WebSocket>();

  let pinger: NodeJS.Timeout | null = null;
  if (pingIntervalMs > 0) {
    pinger = setInterval(() => {
      for (const client of wss.clients) {
        if (!alive.has(client)) {
          client.terminate();
          continue;
        }
        alive.delete(client);
        try {
          client.ping();
        } catch {
          client.terminate();
        }
      }
    }, pingIntervalMs);
    pinger.unref();
  }

  let sweeper: NodeJS.Timeout | null = null;
  if (sweepIntervalMs > 0) {
    sweeper = setInterval(() => {
      try {
        options.realtime.expireAllStalePresence(presenceTtlMs);
      } catch (error) { logger.debug('A shutting-down host must not crash the process from the sweep timer.', error); }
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

    // Protocol and payload-size errors are terminal; the close event performs
    // the subscription cleanup. Without this listener ws would crash the host.
    ws.on('error', () => undefined);
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));

    send({ type: 'ready', orgId: ctx.orgId, userId: ctx.userId, deviceId });

    let windowStartedAt = Date.now();
    let windowCount = 0;
    ws.on('message', (raw) => {
      if (ws.readyState !== ws.OPEN) return;
      if (rateLimit > 0) {
        const now = Date.now();
        if (now - windowStartedAt >= 60_000) {
          windowStartedAt = now;
          windowCount = 0;
        }
        windowCount += 1;
        if (windowCount > rateLimit) {
          ws.close(4008, 'Rate limit exceeded');
          return;
        }
      }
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
      alive.delete(ws);
      options.realtime.disconnect(subId);
    });
  });

  let closed = false;

  return {
    wss,
    handleUpgrade(req, socket, head) {
      if (closed) {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    },
    close() {
      if (closed) return Promise.resolve();
      closed = true;
      if (sweeper) {
        clearInterval(sweeper);
        sweeper = null;
      }
      if (pinger) {
        clearInterval(pinger);
        pinger = null;
      }
      // `wss.close` waits for every client to disconnect before invoking its
      // callback. Terminate them explicitly so host shutdown cannot hang on a
      // connected desktop client.
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch (error) { logger.debug('The client may already be closing.', error); }
      }
      return new Promise((resolve) => wss.close(() => resolve()));
    },
  };
}
