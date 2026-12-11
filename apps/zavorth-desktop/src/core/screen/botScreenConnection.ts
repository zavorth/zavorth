import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { resolveGatewayHttpOrigin } from '@/core/gateway/gatewayHttpClient';
import {
  $canDrive,
  applyScreenFrame,
  applyScreenLease,
  applyScreenLeaseCommand,
  applyScreenStatus,
  clearScreenFrame,
  setScreenError,
  setScreenPhase,
  setScreenTakingOver,
  setScreenViewerId,
} from './botScreenStore';
import {
  SCREEN_CLOSE_BAD_TICKET,
  SCREEN_CLOSE_CONTROL_TAKEN,
  SCREEN_DISPLAY_WS_PATH,
  isScreenLeaseHolder,
  isScreenSocketMessage,
  type ScreenInputMessage,
  type ScreenLeaseResult,
  type ScreenObserveResult,
  type ScreenSocketMessage,
  type ScreenStatusResult,
  type ScreenThumbnailResult,
} from './botScreenTypes';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface BotScreenRpcTransport {
  getScreenStatus(params: { readonly sessionId: string }): Promise<ScreenStatusResult>;
  observeScreen(params: { readonly sessionId: string; readonly viewerId: string }): Promise<ScreenObserveResult>;
  getScreenThumbnail(params: { readonly sessionId: string; readonly viewerId: string }): Promise<ScreenThumbnailResult>;
  acquireScreenLease(params: {
    readonly sessionId: string;
    readonly viewerId: string;
    readonly reason?: string;
  }): Promise<ScreenLeaseResult>;
  releaseScreenLease(params: {
    readonly sessionId: string;
    readonly viewerId: string;
  }): Promise<ScreenLeaseResult>;
}

export interface BotScreenConnectionOptions {
  readonly sessionId: string;
  readonly viewerId?: string;
  readonly rpc?: BotScreenRpcTransport;
  readonly createWebSocket?: (url: string) => WebSocket;
  readonly baseReconnectDelayMs?: number;
  readonly maxReconnectDelayMs?: number;
}

const DEFAULT_BASE_RECONNECT_MS = 500;
const DEFAULT_MAX_RECONNECT_MS = 10_000;

function buildDefaultViewerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `viewer-${crypto.randomUUID()}`;
  }
  return `viewer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildDisplayWebSocketUrl(ticket: string): string {
  const httpOrigin = resolveGatewayHttpOrigin();
  const wsOrigin = httpOrigin.replace(/^http/i, 'ws').replace(/\/+$/, '');
  return `${wsOrigin}${SCREEN_DISPLAY_WS_PATH}?screen_ticket=${encodeURIComponent(ticket)}`;
}

function createRendererScreenRpc(): BotScreenRpcTransport {
  return {
    async getScreenStatus(params) {
      const client = getRendererGatewayClient();
      if (!client?.getScreenStatus) {
        throw new Error('Gateway screen.status RPC unavailable.');
      }
      return client.getScreenStatus(params);
    },
    async observeScreen(params) {
      const client = getRendererGatewayClient();
      if (!client?.observeScreen) {
        throw new Error('Gateway screen.observe RPC unavailable.');
      }
      return client.observeScreen(params);
    },
    async getScreenThumbnail(params) {
      const client = getRendererGatewayClient();
      if (!client?.getScreenThumbnail) {
        throw new Error('Gateway screen.thumbnail RPC unavailable.');
      }
      return client.getScreenThumbnail(params);
    },
    async acquireScreenLease(params) {
      const client = getRendererGatewayClient();
      if (!client?.acquireScreenLease) {
        throw new Error('Gateway screen.lease.acquire RPC unavailable.');
      }
      return client.acquireScreenLease(params);
    },
    async releaseScreenLease(params) {
      const client = getRendererGatewayClient();
      if (!client?.releaseScreenLease) {
        throw new Error('Gateway screen.lease.release RPC unavailable.');
      }
      return client.releaseScreenLease(params);
    },
  };
}

let activeConnectionRef: BotScreenConnection | null = null;

export function getActiveBotScreenConnection(): BotScreenConnection | null {
  return activeConnectionRef;
}

export class BotScreenConnection {
  public readonly sessionId: string;
  private readonly rpc: BotScreenRpcTransport;
  private readonly createWebSocket: (url: string) => WebSocket;
  private readonly baseReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;

  private viewerId: string;
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private closed = false;

  public constructor(options: BotScreenConnectionOptions) {
    this.sessionId = options.sessionId;
    this.viewerId = options.viewerId ?? buildDefaultViewerId();
    this.rpc = options.rpc ?? createRendererScreenRpc();
    this.createWebSocket = options.createWebSocket ?? ((url) => new WebSocket(url));
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? DEFAULT_BASE_RECONNECT_MS;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_MS;
  }

  public getViewerId(): string {
    return this.viewerId;
  }

  public async connect(): Promise<void> {
    this.closed = false;
    activeConnectionRef = this;
    setScreenViewerId(this.viewerId);
    setScreenPhase('connecting');
    setScreenError(null);

    try {
      const status = await this.rpc.getScreenStatus({ sessionId: this.sessionId });
      if (this.closed) return;
      applyScreenStatus(status);
      if (!status.available) {
        return;
      }
      await this.mintAndOpen();
    } catch (error: unknown) {
      if (this.closed) return;
      setScreenPhase('unavailable');
      setScreenError(error instanceof Error ? error.message : String(error));
    }
  }

  public async takeOver(reason?: string): Promise<boolean> {
    setScreenTakingOver(true);
    setScreenError(null);
    try {
      const result = await this.rpc.acquireScreenLease({
        sessionId: this.sessionId,
        viewerId: this.viewerId,
        ...(reason ? { reason } : {}),
      });
      if (result && isScreenLeaseHolder(result.holder) && typeof result.epoch === 'number') {
        applyScreenLeaseCommand(result.holder, result.epoch, { viewerId: this.viewerId });
        return result.acquired ?? result.holder === 'human';
      }
      setScreenTakingOver(false);
      setScreenError('Control could not be acquired.');
      return false;
    } catch (error: unknown) {
      setScreenTakingOver(false);
      setScreenError(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  public async handBack(): Promise<boolean> {
    setScreenTakingOver(true);
    setScreenError(null);
    try {
      const result = await this.rpc.releaseScreenLease({
        sessionId: this.sessionId,
        viewerId: this.viewerId,
      });
      if (result && isScreenLeaseHolder(result.holder) && typeof result.epoch === 'number') {
        applyScreenLeaseCommand(result.holder, result.epoch);
        return result.released ?? result.holder !== 'human';
      }
      setScreenTakingOver(false);
      setScreenError('Control could not be handed back.');
      return false;
    } catch (error: unknown) {
      setScreenTakingOver(false);
      setScreenError(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  public async thumbnail(): Promise<ScreenThumbnailResult | null> {
    try {
      const result = await this.rpc.getScreenThumbnail({
        sessionId: this.sessionId,
        viewerId: this.viewerId,
      });
      return {
        jpegBase64: typeof result.jpegBase64 === 'string' ? result.jpegBase64 : null,
        suppressed: result.suppressed === true,
      };
    } catch {
      return null;
    }
  }

  public canDrive(): boolean {
    return $canDrive.get();
  }

  public sendInput(input: ScreenInputMessage): boolean {
    if (!this.canDrive()) {
      return false;
    }
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      socket.send(JSON.stringify(input));
      return true;
    } catch {
      setScreenError('Display socket dropped while forwarding input.');
      return false;
    }
  }

  public close(): void {
    this.closed = true;
    if (activeConnectionRef === this) {
      activeConnectionRef = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.close();
      } catch (error) { rendererLogger.debug('Socket already closed.', error); }
    }
    clearScreenFrame();
  }

  public reconnectDelayMs(attempt: number): number {
    const exponent = Math.max(0, attempt - 1);
    return Math.min(this.baseReconnectDelayMs * 2 ** exponent, this.maxReconnectDelayMs);
  }

  private async mintAndOpen(): Promise<void> {
    const attempt = ++this.attempt;
    try {
      const minted = await this.rpc.observeScreen({
        sessionId: this.sessionId,
        viewerId: this.viewerId,
      });
      if (this.closed || attempt !== this.attempt) return;
      if (!minted || typeof minted.ticket !== 'string' || !minted.ticket) {
        setScreenError('No viewing ticket issued for this session.');
        return;
      }
      if (typeof minted.viewerId === 'string' && minted.viewerId) {
        this.viewerId = minted.viewerId;
      }
      setScreenViewerId(this.viewerId);
      this.openSocket(minted.ticket);
    } catch (error: unknown) {
      if (this.closed || attempt !== this.attempt) return;
      setScreenError(error instanceof Error ? error.message : String(error));
      this.scheduleReconnect();
    }
  }

  private openSocket(ticket: string): void {
    const url = buildDisplayWebSocketUrl(ticket);
    const socket = this.createWebSocket(url);
    this.socket = socket;

    socket.onmessage = (event: MessageEvent) => this.onSocketMessage(event);
    socket.onopen = () => {
      if (this.reconnectTimer !== null) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      setScreenPhase('live');
      setScreenError(null);
    };
    socket.onclose = (event: CloseEvent) => this.onSocketClose(event.code);
    socket.onerror = () => {
      // Close handler handles reconnect cleanly.
    };
  }

  private onSocketMessage(event: MessageEvent): void {
    let parsed: unknown;
    try {
      parsed = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
    } catch {
      return;
    }
    if (!isScreenSocketMessage(parsed)) {
      return;
    }
    this.applySocketMessage(parsed);
  }

  private applySocketMessage(message: ScreenSocketMessage): void {
    switch (message.type) {
      case 'frame':
        applyScreenFrame(
          `data:image/jpeg;base64,${message.jpegBase64}`,
          message.width,
          message.height,
        );
        break;
      case 'lease':
        applyScreenLease(message.holder, message.epoch, message.reason);
        break;
      case 'status':
        if (!message.available) {
          clearScreenFrame();
          setScreenPhase('unavailable');
        } else if (message.streaming) {
          setScreenPhase('live');
        }
        break;
      case 'close':
        if (message.code === String(SCREEN_CLOSE_CONTROL_TAKEN)) {
          clearScreenFrame();
          setScreenPhase('taken-over');
        }
        break;
    }
  }

  private onSocketClose(code: number): void {
    if (this.closed) return;
    this.socket = null;
    if (code === SCREEN_CLOSE_BAD_TICKET) {
      setScreenError('Viewing ticket rejected. Minting a new ticket…');
      void this.mintAndOpen();
      return;
    }
    if (code === SCREEN_CLOSE_CONTROL_TAKEN) {
      clearScreenFrame();
      setScreenPhase('taken-over');
      return;
    }
    setScreenPhase('reconnecting');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer !== null) return;
    const delay = this.reconnectDelayMs(this.attempt);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.mintAndOpen();
    }, delay);
  }
}
