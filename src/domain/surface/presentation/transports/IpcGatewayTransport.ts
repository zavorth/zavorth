/**
 * IpcGatewayTransport — Transport IPC para Electron (Main ↔ Renderer).
 *
 * Usa ipcRenderer/ipcMain com canais nomeados.
 * JSON-RPC sobre IPC nativo do Electron.
 */
import type { GatewayTransportAdapter, TransportCapabilities, GatewayEvent, GatewayEventKind } from '@zavorth/domain/gateway/contracts/GatewayControlProtocol.js';
import { logger } from '../../../../logger.js';

// Types for Electron (avoids a direct dependency)
interface ElectronIpcRenderer {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  on(channel: string, listener: (...args: unknown[]) => void): void;
  off(channel: string, listener: (...args: unknown[]) => void): void;
  send(channel: string, ...args: unknown[]): void;
}

interface ElectronIpcMain {
  handle(channel: string, listener: (event: ElectronIpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>): void;
  on(channel: string, listener: (event: ElectronIpcMainEvent, ...args: unknown[]) => void): void;
  removeHandler(channel: string): void;
}

interface ElectronIpcMainInvokeEvent {
  sender: { send(channel: string, ...args: unknown[]): void };
}

interface ElectronIpcMainEvent {
  sender: { send(channel: string, ...args: unknown[]): void };
}

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

export interface IpcGatewayTransportOptions {
  channel: string;           // Ex: 'gateway-control'
  isRenderer: boolean;       // true = renderer process, false = main process
  ipcRenderer?: ElectronIpcRenderer;  // Required when isRenderer
  ipcMain?: ElectronIpcMain;          // Required when !isRenderer
}

export class IpcGatewayTransport implements GatewayTransportAdapter {
  readonly transportType = 'ipc';
  readonly capabilities: TransportCapabilities = {
    streaming: true,
    bidirectional: true,
    persistent: true,
    auth: 'none',
  };

  private readonly channel: string;
  private readonly isRenderer: boolean;
  private readonly ipcRenderer?: ElectronIpcRenderer;
  private readonly ipcMain?: ElectronIpcMain;
  private readonly pendingRequests = new Map<string, PendingRequest>();
  private readonly eventHandlers = new Map<GatewayEventKind | '*', Set<(event: GatewayEvent) => void>>();
  private readonly connectionListeners = new Set<(connected: boolean) => void>();
  private connected = false;
  private requestId = 0;
  private closed = false;

  constructor(options: IpcGatewayTransportOptions) {
    this.channel = options.channel;
    this.isRenderer = options.isRenderer;
    this.ipcRenderer = options.ipcRenderer;
    this.ipcMain = options.ipcMain;

    if (this.isRenderer && !this.ipcRenderer) {
      throw new Error('ipcRenderer required for renderer process');
    }
    if (!this.isRenderer && !this.ipcMain) {
      throw new Error('ipcMain required for main process');
    }

    this.setupListeners();
    this.connected = true;
    this.notifyConnectionChange(true);
  }

  private setupListeners(): void {
    if (this.isRenderer) {
      this.ipcRenderer!.on(`${this.channel}:response`, (message) => {
        this.handleResponse(
          message as { id: string; ok: boolean; result?: unknown; error?: { message: string } },
        );
      });
      this.ipcRenderer!.on(`${this.channel}:event`, (event) => {
        this.handleEvent(event as GatewayEvent);
      });
    } else {
      this.ipcMain!.on(`${this.channel}:request`, (event, ...args) => {
        void this.handleMainRequest(
          event as ElectronIpcMainInvokeEvent,
          args[0] as { id: string; method: string; params?: Record<string, unknown> },
        );
      });
      this.ipcMain!.on(`${this.channel}:subscribe`, (event, ...args) => {
        this.handleMainSubscribe(event, String(args[0] ?? ''));
      });
    }
  }

  // ==========================================
  // GatewayTransportAdapter Implementation
  // ==========================================

  async call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.connected) {
      throw new Error('IPC transport not connected');
    }

    const id = `${Date.now()}-${++this.requestId}`;
    const timeoutMs = 30000;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Timeout calling ${method}`));
      }, timeoutMs);

      this.pendingRequests.set(id, { resolve: resolve as (v: unknown) => void, reject, timeout });

      const message = { id, method, params: params ?? {} };

      if (this.isRenderer) {
        this.ipcRenderer!.send(`${this.channel}:request`, message);
      } else {
        // In the main process, call targets a specific renderer
        // That would require a target — simplification: unsupported in main
        throw new Error('call() not supported on main process; use notify() to broadcast');
      }
    });
  }

  notify(method: string, params?: Record<string, unknown>): void {
    if (!this.connected) return;
    const message = { method, params: params ?? {} };

    if (this.isRenderer) {
      this.ipcRenderer!.send(`${this.channel}:notify`, message);
    } else {
      // Broadcast para todos os renderers conectados
      // A real implementation would need to track renderers
      this.ipcMain!.on(`${this.channel}:broadcast`, (event, msg) => {
        event.sender.send(`${this.channel}:event`, msg);
      });
    }
  }

  subscribe(channel: string, handler: (event: GatewayEvent) => void): () => void {
    const kind = channel as GatewayEventKind;
    let handlers = this.eventHandlers.get(kind);
    if (!handlers) {
      handlers = new Set();
      this.eventHandlers.set(kind, handlers);
    }
    handlers.add(handler);
    return () => {
      handlers?.delete(handler);
    };
  }

  async connect(): Promise<void> {
    if (this.connected) return;
    this.connected = true;
    this.notifyConnectionChange(true);
  }

  disconnect(): void {
    if (this.closed) return;
    this.closed = true;
    this.connected = false;
    this.notifyConnectionChange(false);

    for (const [, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('IPC disconnected'));
    }
    this.pendingRequests.clear();
  }

  onConnectionChange(listener: (connected: boolean) => void): () => void {
    this.connectionListeners.add(listener);
    return () => this.connectionListeners.delete(listener);
  }

  // ==========================================
  // Main Process Handlers
  // ==========================================

  private async handleMainRequest(event: ElectronIpcMainInvokeEvent, message: { id: string; method: string; params?: Record<string, unknown> }): Promise<void> {
    try {
      // No main process, delega para o gateway real
      // Here you would call the control socket handler
      const result = await this.forwardToGateway(message.method, message.params);
      event.sender.send(`${this.channel}:response`, { id: message.id, ok: true, result });
    } catch (error) {
      event.sender.send(`${this.channel}:response`, {
        id: message.id,
        ok: false,
        error: { message: error instanceof Error ? error.message : String(error) }
      });
    }
  }

  private handleMainSubscribe(event: ElectronIpcMainEvent, channel: string): void {
    // Subscribe handler - registra o renderer para eventos
    // A real implementation would track renderers per channel
  }

  // ==========================================
  // Renderer Process Handlers
  // ==========================================

  private handleResponse(message: { id: string; ok: boolean; result?: unknown; error?: { message: string } }): void {
    if (this.pendingRequests.has(message.id)) {
      const pending = this.pendingRequests.get(message.id)!;
      this.pendingRequests.delete(message.id);
      clearTimeout(pending.timeout);
      if (message.ok === false) {
        pending.reject(new Error(message.error?.message || 'Request failed'));
      } else {
        pending.resolve(message.result);
      }
    }
  }

  private handleEvent(event: GatewayEvent): void {
    this.dispatchEvent(event);
  }

  private dispatchEvent(event: GatewayEvent): void {
    const wildcardHandlers = this.eventHandlers.get('*' as GatewayEventKind);
    wildcardHandlers?.forEach(h => { try { h(event); } catch (error) { logger.warn('[gateway-transport] event handler failed', error); } });

    const handlers = this.eventHandlers.get(event.kind);
    handlers?.forEach(h => { try { h(event); } catch (error) { logger.warn('[gateway-transport] event handler failed', error); } });
  }

  // ==========================================
  // Gateway Forwarding (Main Process Only)
  // ==========================================

  private async forwardToGateway(method: string, params?: Record<string, unknown>): Promise<unknown> {
    // No main process, isso chama o gateway control socket handler diretamente
    // Dynamic import to avoid a circular dependency
    const { handleGatewayControlSocketMessage } = await import('@zavorth/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js');

    return new Promise((resolve, reject) => {
      handleGatewayControlSocketMessage({
        rawMessage: JSON.stringify({ method, params }),
        state: { sessionId: '', heartbeat: null, unsubscribe: null, controlPlane: null },
        deps: {} as unknown as Parameters<typeof handleGatewayControlSocketMessage>[0]['deps'], // Real implementation would inject deps here.
        sendResponse: (_id, result) => resolve(result),
        sendError: (_id, _code, message) => reject(new Error(message)),
        sendEvent: () => {},
        activateSession: async () => {},
      });
    });
  }

  // ==========================================
  // Helpers
  // ==========================================

  private notifyConnectionChange(connected: boolean): void {
    for (const listener of this.connectionListeners) {
      try { listener(connected); } catch (error) { logger.warn('[gateway-transport] connection listener failed', error); }
    }
  }

  on(kind: GatewayEventKind | '*', handler: (event: GatewayEvent) => void): () => void {
    const handlers = this.eventHandlers.get(kind) || new Set();
    handlers.add(handler);
    this.eventHandlers.set(kind, handlers);
    return () => handlers.delete(handler);
  }
}