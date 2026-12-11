import type { ConversationBackupResult, ConversationRetentionResult, OrgId, UserId } from '@zavorth/gateway-client-core';
import { desktopConversationPersistence } from './DesktopConversationPersistence.js';
import {
  LOCAL_USER_ID,
  PERSONAL_ORG_ID,
  selectedConversationStore,
} from './ConversationStore.js';
import {
  toChatAttachments,
} from './ConversationService.js';
import {
  isSelectedConversationTarget,
  subscribeOutboxNeedsReconciliation,
} from './DesktopConversationService.js';
import {
  GatewayOutboxReconciliationAdapter,
  type GatewayReconciliationRpcClient,
} from './GatewayOutboxReconciliation.js';
import {
  OutboxRecoveryScheduler,
  OutboxRecoveryService,
} from './OutboxRecoveryService.js';
import {
  RealtimeClient,
  type RealtimeTransportEvent,
  type RealtimeTransportPort,
} from '../realtime/RealtimeClient.js';
import { sendChatMessage } from '../gateway/GatewayStores.js';
import { deliverPromptToBot, dispatchPromptToSession } from '../session/SessionBus.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const DEFAULT_RECEIPT_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;

const DEFAULT_WS_RECONNECT_BASE_MS = 500;
const DEFAULT_WS_RECONNECT_MAX_MS = 15_000;

export class BrowserWebSocketRealtimeTransport implements RealtimeTransportPort {
  readonly #url: string;
  readonly #reconnectBaseMs: number;
  #socket: WebSocket | null = null;
  #pendingFrames: Record<string, unknown>[] = [];
  #disposed = false;
  #reconnectAttempt = 0;
  #reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  #handlers: {
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly onReady?: (payload: { readonly orgId?: OrgId; readonly userId?: UserId }) => void;
    readonly onEvent: (event: RealtimeTransportEvent) => void;
    readonly onResume: (
      events: readonly RealtimeTransportEvent[],
      cursor: number,
      truncated: boolean,
    ) => void;
  } | null = null;

  constructor(url: string, options?: { readonly reconnectBaseMs?: number }) {
    this.#url = url;
    this.#reconnectBaseMs = Math.max(20, options?.reconnectBaseMs ?? DEFAULT_WS_RECONNECT_BASE_MS);
  }

  connect(handlers: {
    readonly onOpen: () => void;
    readonly onClose: () => void;
    readonly onReady?: (payload: { readonly orgId?: OrgId; readonly userId?: UserId }) => void;
    readonly onEvent: (event: RealtimeTransportEvent) => void;
    readonly onResume: (
      events: readonly RealtimeTransportEvent[],
      cursor: number,
      truncated: boolean,
    ) => void;
  }): void {
    if (typeof WebSocket === 'undefined') return;
    this.disconnect();
    this.#disposed = false;
    this.#handlers = handlers;
    this.#openSocket();
  }

  #openSocket(): void {
    const handlers = this.#handlers;
    if (this.#disposed || !handlers || typeof WebSocket === 'undefined') return;
    const ws = new WebSocket(this.#url);
    this.#socket = ws;
    ws.addEventListener('open', () => {
      if (this.#socket !== ws) return;
      this.#reconnectAttempt = 0;
      handlers.onOpen();
      const queued = this.#pendingFrames.splice(0);
      for (const frame of queued) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(frame));
        }
      }
    });
    ws.addEventListener('close', () => {
      if (this.#socket === ws) {
        this.#socket = null;
      }
      handlers.onClose();
      if (!this.#disposed) {
        this.#scheduleReconnect();
      }
    });
    ws.addEventListener('error', (error) => {
      rendererLogger.warn('[BrowserWebSocketRealtimeTransport] WebSocket error:', error);
    });
    ws.addEventListener('message', (msg) => {
      try {
        const parsed = JSON.parse(String(msg.data)) as Record<string, unknown>;
        if (parsed.type === 'ready') {
          handlers.onReady?.({
            orgId: typeof parsed.orgId === 'string' ? (parsed.orgId as OrgId) : undefined,
            userId: typeof parsed.userId === 'string' ? (parsed.userId as UserId) : undefined,
          });
        } else if (parsed.type === 'event' && parsed.event && typeof parsed.event === 'object') {
          handlers.onEvent(parsed.event as RealtimeTransportEvent);
        } else if (parsed.type === 'resume' && Array.isArray(parsed.events)) {
          handlers.onResume(
            parsed.events as readonly RealtimeTransportEvent[],
            Number(parsed.cursor ?? 0),
            parsed.truncated === true,
          );
        }
      } catch (error: unknown) {
        rendererLogger.warn('[BrowserWebSocketRealtimeTransport] Ignored malformed realtime frame:', error);
      }
    });
  }

  #scheduleReconnect(): void {
    if (this.#disposed || this.#reconnectTimer !== null) return;
    const delay = Math.min(
      DEFAULT_WS_RECONNECT_MAX_MS,
      this.#reconnectBaseMs * Math.pow(2, Math.min(this.#reconnectAttempt, 6)),
    );
    this.#reconnectAttempt += 1;
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = null;
      this.#openSocket();
    }, delay);
  }

  disconnect(): void {
    this.#disposed = true;
    this.#reconnectAttempt = 0;
    if (this.#reconnectTimer !== null) {
      clearTimeout(this.#reconnectTimer);
      this.#reconnectTimer = null;
    }
    this.#pendingFrames = [];
    if (!this.#socket) return;
    const socket = this.#socket;
    this.#socket = null;
    socket.close();
  }

  send(frame: Record<string, unknown>): void {
    if (this.#socket && this.#socket.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify(frame));
      return;
    }
    if (this.#socket && this.#socket.readyState === WebSocket.CONNECTING) {
      this.#pendingFrames.push(frame);
    }
  }
}

export function resolveDesktopConversationWsUrl(explicitUrl?: string): string {
  if (explicitUrl?.trim()) return explicitUrl.trim();
  const injectedEnv = (globalThis as unknown as { __ZAVORTH_ENV__?: Record<string, string | undefined> }).__ZAVORTH_ENV__;
  const env = injectedEnv ?? (typeof process !== 'undefined' ? process.env : undefined);
  const gatewayUrl = String(env?.VITE_ZAVORTH_GATEWAY_URL ?? '').trim();
  if (gatewayUrl) {
    try {
      const parsed = new URL(gatewayUrl);
      parsed.pathname = '/api/web/conversations/ws';
      parsed.search = '';
      return parsed.toString();
    } catch (error) { rendererLogger.debug('Fall back to default URL when VITE_ZAVORTH_GATEWAY_URL is malformed.', error); }
  }
  return 'ws://127.0.0.1:3000/api/web/conversations/ws';
}

export function createDesktopOutboxRecovery(
  getClient: () => GatewayReconciliationRpcClient | null,
): OutboxRecoveryService | null {
  if (!desktopConversationPersistence) return null;
  return new OutboxRecoveryService({
    persistence: desktopConversationPersistence,
    reconciliation: new GatewayOutboxReconciliationAdapter({
      getClient,
      isSelected: (target) => isSelectedConversationTarget(target),
      dispatchLocal: async ({ payload, sessionId, message, elementContext }) => {
        await dispatchPromptToSession(
          sessionId,
          message,
          elementContext,
          toChatAttachments(payload.attachments),
        );
        return { ok: true, sessionId, status: 'accepted' };
      },
      dispatchSelectedDirect: async ({ payload }) => {
        const result = await sendChatMessage(
          payload.message,
          toChatAttachments(payload.attachments),
        );
        if (Array.isArray(result)) {
          return result[0] ?? { ok: false, sessionId: payload.target.id, status: 'rejected' };
        }
        if ('assignments' in result) {
          throw new Error('Active selection changed to a room while replaying direct submission.');
        }
        return result;
      },
      dispatchSelectedRoom: async ({ payload }) => {
        const result = await sendChatMessage(
          payload.message,
          toChatAttachments(payload.attachments),
        );
        if (Array.isArray(result) || !('assignments' in result)) {
          throw new Error('Active selection changed to a direct session while replaying room submission.');
        }
        return result;
      },
      deliverMention: async ({ agentId, message }) => {
        await deliverPromptToBot(agentId, message);
      },
    }),
    workerId: 'zavorth-desktop-main-renderer',
  });
}

export function createDesktopOutboxRecoveryScheduler(options: {
  readonly orgId?: OrgId;
  readonly getClient: () => GatewayReconciliationRpcClient | null;
  readonly realtimeClient?: RealtimeClient;
  readonly recovery?: OutboxRecoveryService | null;
}): OutboxRecoveryScheduler | null {
  const recovery = options.recovery !== undefined
    ? options.recovery
    : createDesktopOutboxRecovery(options.getClient);
  if (!recovery) return null;

  const orgId = options.orgId ?? PERSONAL_ORG_ID;
  const scheduler = new OutboxRecoveryScheduler({
    orgId,
    recovery,
    subscribeTriggers: (trigger) => {
      const cleanups: Array<() => void> = [];

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        const onOnline = (): void => trigger();
        window.addEventListener('online', onOnline);
        cleanups.push(() => window.removeEventListener('online', onOnline));
      }

      if (options.realtimeClient) {
        let wasConnected = options.realtimeClient.state.connected;
        const unsubRealtime = options.realtimeClient.subscribeListener((snapshot) => {
          if (snapshot.connected && !wasConnected) {
            trigger();
          }
          wasConnected = snapshot.connected;
        });
        cleanups.push(unsubRealtime);
      }

      const unsubOutbox = subscribeOutboxNeedsReconciliation((key) => {
        if (key.orgId === orgId) {
          void scheduler.scheduleFromPersistence();
        }
      });
      cleanups.push(unsubOutbox);

      if (typeof window !== 'undefined' && typeof window.zavorthDesktop?.ipcOn === 'function') {
        const offGatewayState = window.zavorthDesktop.ipcOn('gateway:state-change', (payload: unknown) => {
          const state = (payload as { readonly state?: unknown } | null)?.state;
          if (state === 'connected') {
            trigger();
          }
        });
        cleanups.push(offGatewayState);
      }

      return () => {
        for (const cleanup of cleanups) cleanup();
      };
    },
    onError: (error) => {
      rendererLogger.warn('[DesktopConversationRuntime] Outbox recovery pass failed:', error);
    },
  });

  return scheduler;
}

export function startDesktopShellOutboxRecovery(
  getClient: () => GatewayReconciliationRpcClient | null,
): () => void {
  const scheduler = createDesktopOutboxRecoveryScheduler({
    orgId: PERSONAL_ORG_ID,
    getClient,
  });
  if (!scheduler) return () => {};
  scheduler.start();
  return () => {
    scheduler.stop();
  };
}

export function createDesktopRealtimeClient(options: {
  readonly transport?: RealtimeTransportPort;
  readonly wsUrl?: string;
  readonly getRpcClient: () => GatewayReconciliationRpcClient | null;
}): RealtimeClient {
  const outboxRecovery = createDesktopOutboxRecovery(options.getRpcClient) ?? undefined;
  const transport = options.transport
    ?? new BrowserWebSocketRealtimeTransport(resolveDesktopConversationWsUrl(options.wsUrl));
  return new RealtimeClient({
    orgId: PERSONAL_ORG_ID,
    userId: LOCAL_USER_ID,
    transport,
    persistence: desktopConversationPersistence,
    outboxRecovery,
  });
}

export async function runConversationPersistenceMaintenance(options?: {
  readonly olderThanMs?: number;
  readonly backupDestinationPath?: string;
}): Promise<{
  readonly retention: ConversationRetentionResult | null;
  readonly backup: ConversationBackupResult | null;
}> {
  if (!desktopConversationPersistence) {
    return { retention: null, backup: null };
  }
  const retention = await desktopConversationPersistence.pruneCompletedSubmissions({
    olderThanMs: options?.olderThanMs ?? DEFAULT_RECEIPT_RETENTION_MS,
  });
  const backup = options?.backupDestinationPath
    ? await desktopConversationPersistence.exportBackup(options.backupDestinationPath)
    : null;
  return { retention, backup };
}

export { selectedConversationStore };
