import WebSocket, { type RawData } from 'ws';
import { randomUUID } from 'node:crypto';
import {
  type AgentExecutionStreamChunk,
  type GatewayPromptDispatchPayload,
  type GatewayStatusPayload,
  type RuntimeStateSnapshotPayload,
} from './IpcContracts.js';

export interface GatewayStreamCallbacks {
  readonly onChunk: (chunk: AgentExecutionStreamChunk) => void;
  readonly onFinish?: () => void;
  readonly onError?: (err: Error) => void;
}

export class GatewayUnavailableError extends Error {
  constructor(message = 'Zavorth Gateway is offline or unreachable.') {
    super(message);
    this.name = 'GatewayUnavailableError';
  }
}

export class GatewayProtocolError extends Error {
  constructor(
    message: string,
    public readonly code?: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'GatewayProtocolError';
  }
}

export class GatewayTimeoutError extends Error {
  constructor(message = 'Gateway request timed out.') {
    super(message);
    this.name = 'GatewayTimeoutError';
  }
}

interface PendingRpcRequest {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

interface JsonRpcRequest {
  readonly jsonrpc: '2.0';
  readonly method: string;
  readonly params?: Record<string, unknown>;
  readonly id: string;
}

interface JsonRpcResponse {
  readonly jsonrpc: '2.0';
  readonly id?: string;
  readonly result?: unknown;
  readonly error?: {
    readonly code: number;
    readonly message: string;
    readonly data?: unknown;
  };
}

interface JsonRpcNotification {
  readonly jsonrpc?: '2.0';
  readonly method?: string;
  readonly event?: string;
  readonly type?: string;
  readonly params?: Record<string, unknown>;
  readonly payload?: Record<string, unknown>;
}

export class GatewayStreamBridge {
  private activeWs: WebSocket | null = null;
  private currentActivePort = 4040;
  private isConnected = false;
  private isConnecting = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 5;

  private readonly pendingRequests = new Map<string, PendingRpcRequest>();
  private readonly sessionListeners = new Map<string, (event: JsonRpcNotification) => void>();
  private readonly activeAbortControllers = new Map<string, AbortController>();

  constructor(private readonly defaultPort = 4040) {
    this.currentActivePort = defaultPort;
  }

  public getStatus(): GatewayStatusPayload {
    return {
      connected: this.isConnected,
      url: this.getGatewayUrl(this.currentActivePort),
      activePort: this.currentActivePort,
      mode: this.isConnected ? 'live-gateway' : 'disconnected',
    };
  }

  public getGatewayUrl(port = this.currentActivePort): string {
    return `ws://127.0.0.1:${port}/api/ws`;
  }

  public async probeAndConnect(): Promise<boolean> {
    if (this.isConnected && this.activeWs && this.activeWs.readyState === WebSocket.OPEN) {
      return true;
    }

    if (this.isConnecting) {
      return false;
    }

    const candidatePorts = [
      process.env.ZAVORTH_GATEWAY_PORT ? Number(process.env.ZAVORTH_GATEWAY_PORT) : null,
      this.defaultPort,
      18789,
      8080,
    ].filter((p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0);

    for (const port of candidatePorts) {
      const url = this.getGatewayUrl(port);
      const connected = await this.tryConnectWs(url, port);
      if (connected) {
        this.currentActivePort = port;
        this.isConnected = true;
        this.reconnectAttempts = 0;
        return true;
      }
    }

    this.isConnected = false;
    return false;
  }

  private tryConnectWs(url: string, port: number): Promise<boolean> {
    return new Promise((resolve) => {
      this.isConnecting = true;
      try {
        const ws = new WebSocket(url, {
          handshakeTimeout: 2000,
        });

        const timer = setTimeout(() => {
          ws.terminate();
          this.isConnecting = false;
          resolve(false);
        }, 2500);

        ws.on('open', () => {
          clearTimeout(timer);
          this.isConnecting = false;
          this.attachWebSocket(ws, port);
          resolve(true);
        });

        ws.on('error', () => {
          clearTimeout(timer);
          this.isConnecting = false;
          resolve(false);
        });
      } catch {
        this.isConnecting = false;
        resolve(false);
      }
    });
  }

  private attachWebSocket(ws: WebSocket, port: number): void {
    if (this.activeWs && this.activeWs !== ws) {
      try {
        this.activeWs.close();
      } catch {
        // Safe cleanup
      }
    }

    this.activeWs = ws;
    this.currentActivePort = port;
    this.isConnected = true;

    ws.on('message', (data: RawData) => {
      this.handleIncomingRawMessage(data);
    });

    ws.on('close', () => {
      this.isConnected = false;
      this.activeWs = null;
      this.rejectAllPendingRequests(new GatewayUnavailableError('Gateway connection closed.'));
      this.scheduleReconnect();
    });

    ws.on('error', (err) => {
      console.warn(`[GatewayStreamBridge] WebSocket error on port ${port}:`, err.message);
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    const backoffMs = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 8000);
    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      await this.probeAndConnect();
    }, backoffMs);
  }

  private handleIncomingRawMessage(data: RawData): void {
    try {
      const text = typeof data === 'string' ? data : data.toString('utf-8');
      const parsed = JSON.parse(text) as Record<string, unknown>;

      // Check if it is a response to a pending request (has "id" and ("result" or "error"))
      if ('id' in parsed && typeof parsed.id === 'string' && this.pendingRequests.has(parsed.id)) {
        const pending = this.pendingRequests.get(parsed.id);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingRequests.delete(parsed.id);
          const response = parsed as unknown as JsonRpcResponse;
          if (response.error) {
            pending.reject(
              new GatewayProtocolError(
                response.error.message || 'RPC Error',
                response.error.code,
                response.error.data
              )
            );
          } else {
            pending.resolve(response.result);
          }
        }
        return;
      }

      // Check if it is a streaming event or notification
      const notification = parsed as unknown as JsonRpcNotification;
      const eventName = notification.event || notification.method || notification.type;
      const payload = (notification.payload || notification.params || {}) as Record<string, unknown>;
      const sessionId = String(payload.sessionId || payload.session_id || payload.sessionKey || '');

      if (sessionId && this.sessionListeners.has(sessionId)) {
        const listener = this.sessionListeners.get(sessionId);
        listener?.(notification);
      } else {
        // Broadcast to all active session listeners if no specific session id
        for (const listener of this.sessionListeners.values()) {
          listener(notification);
        }
      }
    } catch (err) {
      console.error('[GatewayStreamBridge] Failed to parse message frame:', err);
    }
  }

  private rejectAllPendingRequests(error: Error): void {
    for (const [id, pending] of this.pendingRequests.entries()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pendingRequests.clear();
  }

  public async request<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs = 15000
  ): Promise<T> {
    if (!this.isConnected || !this.activeWs || this.activeWs.readyState !== WebSocket.OPEN) {
      const connected = await this.probeAndConnect();
      if (!connected || !this.activeWs || this.activeWs.readyState !== WebSocket.OPEN) {
        throw new GatewayUnavailableError(
          `Cannot send RPC '${method}': Gateway unavailable at ${this.getGatewayUrl()}`
        );
      }
    }

    const id = randomUUID();
    const frame: JsonRpcRequest = {
      jsonrpc: '2.0',
      method,
      params,
      id,
    };

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new GatewayTimeoutError(`Request '${method}' timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingRequests.set(id, {
        resolve: (val) => resolve(val as T),
        reject,
        timer,
      });

      try {
        this.activeWs?.send(JSON.stringify(frame));
      } catch (err) {
        clearTimeout(timer);
        this.pendingRequests.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  public notify(method: string, params?: Record<string, unknown>): void {
    if (!this.isConnected || !this.activeWs || this.activeWs.readyState !== WebSocket.OPEN) {
      return;
    }

    const frame = {
      jsonrpc: '2.0',
      method,
      params,
    };

    try {
      this.activeWs.send(JSON.stringify(frame));
    } catch (err) {
      console.warn(`[GatewayStreamBridge] Failed to send notification '${method}':`, err);
    }
  }

  public async dispatchPrompt(
    payload: GatewayPromptDispatchPayload,
    callbacks: GatewayStreamCallbacks
  ): Promise<void> {
    const { sessionId } = payload;
    const abortController = new AbortController();
    this.activeAbortControllers.set(sessionId, abortController);
    const { signal } = abortController;

    if (!this.isConnected || !this.activeWs || this.activeWs.readyState !== WebSocket.OPEN) {
      const connected = await this.probeAndConnect();
      if (!connected || !this.activeWs || this.activeWs.readyState !== WebSocket.OPEN) {
        throw new GatewayUnavailableError(
          `Cannot execute prompt: Zavorth Gateway is offline at ws://127.0.0.1:${this.currentActivePort}. Start the Gateway service to run prompts.`
        );
      }
    }

    const eventListener = (notification: JsonRpcNotification) => {
      if (signal.aborted) return;
      this.translateAndEmitStreamFrame(notification, sessionId, callbacks);
    };

    this.sessionListeners.set(sessionId, eventListener);

    try {
      // 1. Subscribe to session stream updates over official JSON-RPC method
      try {
        await this.request('sessions.subscribe', {
          key: sessionId,
        }, 5000);
      } catch {
        // sessions.subscribe might already be active or supported ambiently
      }

      if (signal.aborted) return;

      // 2. Dispatch prompt via canonical JSON-RPC method
      await this.request('chat.send', {
        sessionKey: sessionId,
        text: payload.prompt,
        model: payload.modelId,
        effort: payload.effort,
        permissionsMode: payload.permissionsMode,
        workspacePath: payload.workspacePath,
        elementContext: payload.elementContext,
      }, 60000);
    } catch (err) {
      if (!signal.aborted) {
        const error = err instanceof Error ? err : new Error(String(err));
        callbacks.onError?.(error);
        callbacks.onChunk({
          sessionId,
          type: 'error',
          content: error.message,
        });
        throw error;
      }
    } finally {
      if (signal.aborted) {
        this.sessionListeners.delete(sessionId);
        this.activeAbortControllers.delete(sessionId);
      }
    }
  }

  private translateAndEmitStreamFrame(
    notification: JsonRpcNotification,
    sessionId: string,
    callbacks: GatewayStreamCallbacks
  ): void {
    const eventType = String(notification.event || notification.method || notification.type || '');
    const payload = (notification.payload || notification.params || {}) as Record<string, unknown>;

    // Handle canonical chat stream event frames
    if (eventType === 'chat') {
      const state = String(payload.state || '');
      const deltaText = typeof payload.deltaText === 'string' ? payload.deltaText : '';
      const thoughtText = typeof payload.thought === 'string' ? payload.thought : '';

      if (thoughtText) {
        callbacks.onChunk({
          sessionId,
          type: 'thought-delta',
          content: thoughtText,
        });
      }

      if (state === 'delta' && deltaText) {
        callbacks.onChunk({
          sessionId,
          type: 'text-delta',
          content: deltaText,
        });
      } else if (state === 'final') {
        callbacks.onChunk({
          sessionId,
          type: 'finish',
          content: '',
          metadata: payload,
        });
        this.cleanupSessionStream(sessionId);
        callbacks.onFinish?.();
      } else if (state === 'error') {
        const errorMessage = String(payload.error || payload.message || 'Gateway chat error');
        callbacks.onChunk({
          sessionId,
          type: 'error',
          content: errorMessage,
        });
        this.cleanupSessionStream(sessionId);
        callbacks.onError?.(new Error(errorMessage));
      } else if (state === 'aborted') {
        callbacks.onChunk({
          sessionId,
          type: 'finish',
          content: '',
          metadata: { aborted: true },
        });
        this.cleanupSessionStream(sessionId);
        callbacks.onFinish?.();
      }
      return;
    }

    // Handle generic streaming frames
    switch (eventType) {
      case 'thinking.delta':
      case 'thought-delta': {
        const content = String(payload.text || payload.content || '');
        if (content) {
          callbacks.onChunk({
            sessionId,
            type: 'thought-delta',
            content,
          });
        }
        break;
      }

      case 'tool.start':
      case 'tool.generating':
      case 'tool-call': {
        callbacks.onChunk({
          sessionId,
          type: 'tool-call',
          content: String(payload.name || payload.toolName || 'tool'),
          metadata: payload,
        });
        break;
      }

      case 'tool.complete':
      case 'tool-result': {
        callbacks.onChunk({
          sessionId,
          type: 'tool-result',
          content: String(payload.result || ''),
          metadata: payload,
        });
        break;
      }

      case 'message.delta':
      case 'text-delta': {
        const content = String(payload.text || payload.content || '');
        if (content) {
          callbacks.onChunk({
            sessionId,
            type: 'text-delta',
            content,
          });
        }
        break;
      }

      case 'message.complete':
      case 'finish': {
        callbacks.onChunk({
          sessionId,
          type: 'finish',
          content: '',
          metadata: payload,
        });
        this.cleanupSessionStream(sessionId);
        callbacks.onFinish?.();
        break;
      }

      case 'error': {
        const message = String(payload.message || 'Gateway execution error');
        callbacks.onChunk({
          sessionId,
          type: 'error',
          content: message,
        });
        this.cleanupSessionStream(sessionId);
        callbacks.onError?.(new Error(message));
        break;
      }
    }
  }

  private cleanupSessionStream(sessionId: string): void {
    this.sessionListeners.delete(sessionId);
    this.activeAbortControllers.delete(sessionId);
  }

  public cancel(sessionId: string): void {
    const controller = this.activeAbortControllers.get(sessionId);
    if (controller) {
      controller.abort();
      this.activeAbortControllers.delete(sessionId);
    }

    this.cleanupSessionStream(sessionId);

    if (this.isConnected && this.activeWs && this.activeWs.readyState === WebSocket.OPEN) {
      try {
        this.notify('chat.abort', { sessionKey: sessionId });
        this.notify('sessions.abort', { sessionKey: sessionId });
      } catch (err) {
        console.error('[GatewayStreamBridge] Failed to dispatch abort over JSON-RPC:', err);
      }
    }
  }

  // Canonical JSON-RPC State Mutation Helpers
  public async setModel(providerId: string, modelId: string): Promise<boolean> {
    try {
      await this.request('config.patch', {
        patch: {
          runtime: {
            model: {
              provider: providerId,
              id: modelId,
            },
          },
        },
      }, 5000);
      return true;
    } catch {
      return false;
    }
  }

  public async setEffort(level: string): Promise<boolean> {
    try {
      await this.request('config.patch', {
        patch: {
          runtime: {
            effort: {
              level: level.toLowerCase(),
            },
          },
        },
      }, 5000);
      return true;
    } catch {
      return false;
    }
  }

  public async setWorkspace(workspace: { id: string; name: string; path?: string }): Promise<boolean> {
    try {
      await this.request('config.patch', {
        patch: {
          runtime: {
            workspace: {
              id: workspace.id,
              label: workspace.name,
              path: workspace.path || null,
            },
          },
        },
      }, 5000);
      return true;
    } catch {
      return false;
    }
  }

  public async setPermission(mode: string): Promise<boolean> {
    try {
      await this.request('config.patch', {
        patch: {
          runtime: {
            permissionsMode: mode,
          },
        },
      }, 5000);
      return true;
    } catch {
      return false;
    }
  }

  public async queryRuntimeState(): Promise<RuntimeStateSnapshotPayload | null> {
    if (!this.isConnected) {
      return null;
    }
    try {
      const configSnapshot = await this.request<Record<string, unknown>>('config.get', {}, 5000);
      const runtime = (configSnapshot?.runtime || {}) as Record<string, unknown>;
      const model = (runtime?.model || {}) as Record<string, unknown>;
      const effort = (runtime?.effort || {}) as Record<string, unknown>;
      const workspace = (runtime?.workspace || {}) as Record<string, unknown>;

      return {
        model: {
          id: String(model.id || 'deepseek-v4'),
          label: String(model.label || model.id || 'DeepSeek-V4.1-Flash'),
          provider: String(model.provider || 'DeepSeek'),
          connected: true,
          connectedModelIds: Array.isArray(model.connectedModelIds)
            ? (model.connectedModelIds as string[])
            : ['deepseek-v4', 'claude-37-sonnet'],
        },
        effort: {
          level: String(effort.level || 'standard'),
          requestedLevel: typeof effort.requestedLevel === 'string' ? effort.requestedLevel : undefined,
          effectiveLevel: typeof effort.effectiveLevel === 'string' ? effort.effectiveLevel : undefined,
        },
        workspace: {
          id: String(workspace.id || 'dev-workspace'),
          label: String(workspace.label || 'DEV WORKSPACE'),
          path: typeof workspace.path === 'string' ? workspace.path : null,
        },
        permissionsMode: String(runtime.permissionsMode || 'Workspace Auto'),
      };
    } catch {
      return null;
    }
  }
}

export const gatewayStreamBridge = new GatewayStreamBridge();
