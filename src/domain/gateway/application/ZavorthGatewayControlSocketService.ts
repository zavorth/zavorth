import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import type * as http from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { handleGatewayControlSocketMessage } from '../zavorth-gateway-control-socket/controlSocketDispatch.js';
import {
  createConversationRealtimeSocketServer,
  type ConversationRealtimeSocketServer,
} from '../zavorth-gateway-control-socket/conversationRealtimeSocket.js';
import type { ConversationAuthContext } from './GatewayConversationService.js';
import type { GatewayConversationRealtimeService } from './GatewayConversationRealtimeService.js';
import {
  activateGatewayControlSession,
  initializeGatewayControlConnection,
} from '../zavorth-gateway-control-socket/controlSocketSession.js';

import type {
  GatewayCallerAuthContext,
  GatewayConnectionState,
  GatewayControlReplayMode,
  GatewayControlSocketDeps,
  GatewayControlSocketEvent,
  GatewayControlSocketResponse,
} from '../zavorth-gateway-control-socket/controlSocketTypes.js';

export type { GatewayControlSocketDeps } from '../zavorth-gateway-control-socket/controlSocketTypes.js';

type ConnectedGatewayClient = {
  readonly ws: WebSocket;
  readonly caller: GatewayCallerAuthContext;
  invalidated: boolean;
  invalidatedReason?: string;
};

const CONTROL_ADMIN_SCOPES: readonly string[] = [
  'operator.admin',
  'operator.read',
  'operator.write',
  'operator.approvals',
  'operator.pairing',
];

function readHeaderString(req: http.IncomingMessage, name: string): string {
  const raw = req.headers?.[name.toLowerCase()] ?? req.headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || '').trim();
}

function readBearerToken(req: http.IncomingMessage): string {
  const authHeader = readHeaderString(req, 'authorization');
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return '';
  }
  return authHeader.slice(7).trim();
}

export class ZavorthGatewayControlSocketService {
  private readonly defaultPath: string;
  private wss: WebSocketServer | null = null;
  private conversationWss: ConversationRealtimeSocketServer | null = null;
  private conversationRealtimeService: GatewayConversationRealtimeService | null = null;
  private conversationAuthenticate: ((
    req: http.IncomingMessage,
    url: URL,
  ) => ConversationAuthContext | null) | null = null;
  private readonly ownedShutdownCallbacks = new Set<() => void>();
  private readonly ownedStores = new Set<{ close(): void }>();
  private readonly connectedClients = new Map<WebSocket, ConnectedGatewayClient>();

  constructor(pathname: string = '/api/web/gateway/ws') {
    this.defaultPath = pathname;
  }

  public handleUpgrade(
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
    deps: GatewayControlSocketDeps & {
      readonly realtimeService?: GatewayConversationRealtimeService;
      readonly authenticateConversationRealtime?: (
        req: http.IncomingMessage,
        url: URL,
      ) => ConversationAuthContext | null;
    },
  ): boolean {
    this.registerLifecycleResources(deps);
    const pathname = deps.path || this.defaultPath;
    const origin = req.headers.host || '127.0.0.1';
    const url = new URL(req.url || '/', `ws://${origin}`);
    if (
      url.pathname === '/api/web/conversations/ws'
      || url.pathname === '/api/domain/surface/web/conversations/ws'
    ) {
      return this.handleConversationRealtimeUpgrade(req, socket, head, deps);
    }
    // The canonical control plane lives under the domain-prefixed surface
    // route; the unprefixed path stays accepted so already-installed clients
    // keep working across the migration.
    const acceptedGatewayPaths = new Set([
      pathname,
      '/api/domain/surface/web/gateway/ws',
      '/api/web/gateway/ws',
      '/api/ws',
      '/ws',
    ]);
    if (!acceptedGatewayPaths.has(url.pathname)) {
      return false;
    }

    if (deps.unavailableReason) {
      this.rejectUpgrade(socket, 503, 'Service Unavailable', deps.unavailableReason);
      return true;
    }

    const deviceId = readHeaderString(req, 'x-zavorth-device-id')
      || String(url.searchParams.get('deviceId') || '').trim();
    const deviceToken = readHeaderString(req, 'x-zavorth-device-token')
      || String(url.searchParams.get('deviceToken') || '').trim()
      || (deviceId ? (readBearerToken(req) || String(url.searchParams.get('token') || '').trim()) : '');
    const deviceRole = readHeaderString(req, 'x-zavorth-device-role')
      || String(url.searchParams.get('role') || '').trim()
      || 'operator';
    const rawScopesParam = readHeaderString(req, 'x-zavorth-device-scopes')
      || String(url.searchParams.get('scopes') || '').trim();
    const requestedScopes = rawScopesParam
      ? rawScopesParam.split(',').map((entry) => entry.trim()).filter(Boolean)
      : [];

    let callerContext: GatewayCallerAuthContext;
    if (deviceId || deviceToken) {
      if (!deviceId || !deviceToken || !deps.verifyDeviceToken) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return true;
      }
      const verified = deps.verifyDeviceToken({
        deviceId,
        token: deviceToken,
        role: deviceRole,
        scopes: requestedScopes,
      });
      if (!verified.ok) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return true;
      }
      callerContext = {
        deviceId: verified.deviceId,
        role: verified.role,
        scopes: [...verified.scopes],
        isAdmin: verified.role === 'operator' && verified.scopes.includes('operator.admin'),
        isDeviceTokenAuth: true,
      };
    } else {
      if (deps.authorize && !deps.authorize(req, url)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return true;
      }
      const explicitCallerDeviceId = readHeaderString(req, 'x-zavorth-caller-device-id')
        || String(url.searchParams.get('callerDeviceId') || '').trim()
        || null;
      callerContext = {
        deviceId: explicitCallerDeviceId,
        role: 'operator',
        scopes: CONTROL_ADMIN_SCOPES,
        isAdmin: true,
        isDeviceTokenAuth: false,
      };
    }

    const requestedSessionId = String(url.searchParams.get('sessionId') || '').trim();
    let bridgeSessionId = '';
    try {
      bridgeSessionId = String(deps.resolveSessionId(url) || '').trim();
    } catch {
      // A bridge that cannot resolve a session yields to the createSession
      // fallback instead of throwing out of the upgrade and killing the host.
      bridgeSessionId = '';
    }
    const resolvedSessionId = requestedSessionId || bridgeSessionId || deps.createSession();

    this.ensureNoServerInstance();
    this.wss!.handleUpgrade(req, socket, head, (ws) => {
      this.connectedClients.set(ws, { ws, caller: callerContext, invalidated: false });
      ws.on('close', () => {
        this.connectedClients.delete(ws);
      });
      void this.initializeConnection(ws, resolvedSessionId, url, deps, callerContext);
    });
    return true;
  }

  public hasConnectedClientsForDevice(deviceId: string): boolean {
    const cleanId = deviceId.trim();
    if (!cleanId) {
      return false;
    }
    for (const client of this.connectedClients.values()) {
      if (
        client.caller.isDeviceTokenAuth
        && client.caller.deviceId === cleanId
        && !client.invalidated
        && client.ws.readyState === client.ws.OPEN
      ) {
        return true;
      }
    }
    return false;
  }

  public invalidateClientsForDevice(
    deviceId: string,
    params?: { readonly role?: string; readonly reason?: string },
  ): void {
    const cleanId = deviceId.trim();
    if (!cleanId) {
      return;
    }
    const roleFilter = params?.role?.trim() || null;
    for (const client of this.connectedClients.values()) {
      if (!client.caller.isDeviceTokenAuth || client.caller.deviceId !== cleanId) {
        continue;
      }
      if (roleFilter && client.caller.role !== roleFilter) {
        continue;
      }
      client.invalidated = true;
      client.invalidatedReason = params?.reason || 'device-token-revoked';
    }
  }

  public disconnectClientsForDevice(
    deviceId: string,
    params?: { readonly role?: string },
  ): void {
    const cleanId = deviceId.trim();
    if (!cleanId) {
      return;
    }
    const roleFilter = params?.role?.trim() || null;
    for (const client of this.connectedClients.values()) {
      if (!client.caller.isDeviceTokenAuth || client.caller.deviceId !== cleanId) {
        continue;
      }
      if (roleFilter && client.caller.role !== roleFilter) {
        continue;
      }
      client.invalidated = true;
      try {
        if (
          client.ws.readyState === client.ws.OPEN
          || client.ws.readyState === client.ws.CONNECTING
        ) {
          client.ws.close(4001, client.invalidatedReason || 'device-token-revoked');
        }
      } catch (error: unknown) {
        logger.warn('[ZavorthGatewayControlSocket] device disconnect failed', error);
      }
    }
  }

  public shutdown(): void {
    this.wss?.clients.forEach((client) => {
      try {
        client.close();
      } catch (error: unknown) {
        logger.warn('[ZavorthGatewayControlSocket] resource cleanup failed', error);
      }
    });
    this.wss?.close();
    this.wss = null;
    this.closeConversationSocketServer();
    for (const closeCallback of this.ownedShutdownCallbacks) {
      try {
        closeCallback();
      } catch (error: unknown) {
        logger.warn('[ZavorthGatewayControlSocket] owned shutdown hook failed', error);
      }
    }
    this.ownedShutdownCallbacks.clear();
    for (const store of this.ownedStores) {
      try {
        store.close();
      } catch (error: unknown) {
        logger.warn('[ZavorthGatewayControlSocket] conversation store close failed', error);
      }
    }
    this.ownedStores.clear();
  }

  private registerLifecycleResources(deps: GatewayControlSocketDeps): void {
    if (deps.onShutdown) {
      this.ownedShutdownCallbacks.add(deps.onShutdown);
    }
    const store = deps.conversationStore ?? (deps.onShutdown ? undefined : deps.conversationService?.store);
    // The conversation service exposes a persistence port, which is not required
    // to own a lifecycle. Only closable adapters are registered for shutdown.
    if (store && typeof (store as { close?: unknown }).close === 'function') {
      this.ownedStores.add(store as { close(): void });
    }
  }

  private handleConversationRealtimeUpgrade(
    req: http.IncomingMessage,
    socket: Duplex,
    head: Buffer,
    deps: {
      readonly unavailableReason?: string | null;
      readonly realtimeService?: GatewayConversationRealtimeService;
      readonly authenticateConversationRealtime?: (
        req: http.IncomingMessage,
        url: URL,
      ) => ConversationAuthContext | null;
    },
  ): boolean {
    if (deps.unavailableReason) {
      this.rejectUpgrade(socket, 503, 'Service Unavailable', deps.unavailableReason);
      return true;
    }
    if (!deps.realtimeService || !deps.authenticateConversationRealtime) {
      this.rejectUpgrade(
        socket,
        503,
        'Service Unavailable',
        'Conversation realtime service unavailable for WebSocket upgrade on this host.',
      );
      return true;
    }

    this.conversationAuthenticate = deps.authenticateConversationRealtime;
    if (!this.conversationWss || this.conversationRealtimeService !== deps.realtimeService) {
      this.closeConversationSocketServer();
      this.conversationRealtimeService = deps.realtimeService;
      this.conversationAuthenticate = deps.authenticateConversationRealtime;
      this.conversationWss = createConversationRealtimeSocketServer({
        realtime: deps.realtimeService,
        authenticate: (request, requestUrl) => this.conversationAuthenticate?.(request, requestUrl) ?? null,
      });
    }
    this.conversationWss.handleUpgrade(req, socket, head);
    return true;
  }

  private closeConversationSocketServer(): void {
    if (this.conversationWss) {
      this.conversationWss.wss.clients.forEach((client) => {
        try {
          client.close();
        } catch (error: unknown) {
          logger.warn('[ZavorthGatewayControlSocket] conversation realtime client cleanup failed', error);
        }
      });
      void this.conversationWss.close();
      this.conversationWss = null;
    }
    this.conversationRealtimeService = null;
    this.conversationAuthenticate = null;
  }

  private rejectUpgrade(socket: Duplex, statusCode: number, statusText: string, message: string): void {
    socket.write(
      `HTTP/1.1 ${statusCode} ${statusText}\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\n${message}`,
    );
    socket.destroy();
  }

  /**
   * Broadcasts a gateway event to every connected client as a JSON-RPC
   * notification (`{method: 'event', params: GatewayEvent}`) — the wire the
   * desktop's JsonRpcGatewayClient parses and dispatches to its event hub.
   * Session-less signals (cron.changed, sessions.changed, …) reach all open
   * sockets so every window refetches the instant state moves.
   */
  public broadcastGatewayEvent(event: { type: string; payload?: unknown }): void {
    if (!this.wss) {
      return;
    }
    const frame = JSON.stringify({ method: 'event', params: event });
    for (const client of this.wss.clients) {
      if (client.readyState === client.OPEN) {
        try {
          client.send(frame);
        } catch (error: unknown) {
          logger.warn('[ZavorthGatewayControlSocket] broadcast failed', error);
        }
      }
    }
  }

  private ensureNoServerInstance(): void {
    if (this.wss) {
      return;
    }
    this.wss = new WebSocketServer({ noServer: true });
  }

  private async initializeConnection(
    ws: WebSocket,
    sessionId: string,
    url: URL,
    deps: GatewayControlSocketDeps,
    callerContext: GatewayCallerAuthContext,
  ): Promise<void> {
    const send = (payload: GatewayControlSocketEvent) => this.send(ws, payload);
    await initializeGatewayControlConnection({
      ws,
      sessionId,
      url,
      deps,
      send,
      callerContext,
      activateSession: (state, targetSessionId, replayMode) => this.activateSession(
        state,
        targetSessionId,
        deps,
        replayMode,
        send,
      ),
      onMessage: (state, rawMessage) => this.handleMessage(ws, state, rawMessage, deps),
    });
  }

  private activateSession(
    state: GatewayConnectionState,
    sessionId: string,
    deps: GatewayControlSocketDeps,
    replayMode: GatewayControlReplayMode,
    send: (payload: GatewayControlSocketEvent) => void,
  ): Promise<void> {
    return activateGatewayControlSession({
      state,
      sessionId,
      deps,
      replayMode,
      send,
    });
  }

  private async handleMessage(
    ws: WebSocket,
    state: GatewayConnectionState,
    rawMessage: string,
    deps: GatewayControlSocketDeps,
  ): Promise<void> {
    const tracked = this.connectedClients.get(ws);
    if (tracked?.invalidated) {
      let reqId: string | null = null;
      try {
        const parsed = JSON.parse(rawMessage) as { id?: string | null };
        reqId = parsed?.id ? String(parsed.id) : null;
      } catch {
        reqId = null;
      }
      this.sendError(
        ws,
        reqId,
        'device_token_revoked',
        tracked.invalidatedReason || 'Device token invalidated or revoked.',
      );
      try {
        ws.close(4001, tracked.invalidatedReason || 'device-token-revoked');
      } catch (error: unknown) {
        logger.warn('[ZavorthGatewayControlSocket] failed closing invalidated device socket', error);
      }
      return;
    }
    return handleGatewayControlSocketMessage({
      rawMessage,
      state,
      deps,
      activateSession: (sessionId, replayMode) => this.activateSession(
        state,
        sessionId,
        deps,
        replayMode,
        (payload) => this.send(ws, payload),
      ),
      sendResponse: (id, result) => this.sendResponse(ws, id, result),
      sendError: (id, code, message) => this.sendError(ws, id, code, message),
      sendEvent: (type, payload) => this.broadcastGatewayEvent({ type, payload }),
    });
  }

  private send(ws: WebSocket, payload: GatewayControlSocketEvent): void {
    if (ws.readyState !== ws.OPEN) {
      return;
    }
    ws.send(JSON.stringify(payload));
  }

  private sendResponse(ws: WebSocket, id: string | null, result: unknown): void {
    const payload: GatewayControlSocketResponse = {
      type: 'response',
      id,
      ok: true,
      result,
    };
    this.send(ws, payload);
  }

  private sendError(ws: WebSocket, id: string | null, code: string, message: string): void {
    const payload: GatewayControlSocketResponse = {
      type: 'response',
      id,
      ok: false,
      error: {
        code,
        message,
      },
    };
    this.send(ws, payload);
  }
}
