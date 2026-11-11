import { randomUUID } from 'node:crypto';
import { isThinkLevel } from '@zavorth/gateway-protocol/thinking-levels';
import {
  type AgentExecutionStreamChunk,
  type GatewayPromptDispatchPayload,
  type GatewaySessionCreatePayload,
  type GatewaySessionSummary,
  type GatewayStatusPayload,
  type RuntimeStateSnapshotPayload,
} from './IpcContracts.js';
import { GatewayTransport } from './gateway/GatewayTransport.js';
import { loadOrCreateDesktopDeviceIdentity } from './gateway/DeviceIdentity.js';
import {
  DESKTOP_DEVICE_IDENTITY_FILE,
  resolveGatewayConnectionProfile,
} from './gateway/ConnectionProfile.js';

declare const __DESKTOP_VERSION__: string;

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
    public readonly details?: unknown,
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

/** A Gateway event frame as the desktop consumes it. */
type GatewayEvent = {
  readonly event: string;
  readonly payload?: unknown;
};

/** A session row as the gateway publishes it. */
type GatewaySessionRow = {
  readonly key?: string;
  readonly title?: string;
  readonly displayName?: string;
  readonly createdAt?: number;
  readonly updatedAt?: number;
  readonly status?: string;
  readonly permissionMode?: string;
  readonly model?: string;
  readonly thinkingLevel?: string;
};

/**
 * The desktop's view of the Gateway.
 *
 * The wire protocol, the handshake and the reconnect policy belong to the
 * shared client; this bridge owns the desktop's session streams and the
 * translation of Gateway events into the chunks the renderer consumes.
 */
export class GatewayStreamBridge {
  private transport: GatewayTransport | null = null;
  private transportFailure: Error | null = null;
  private readonly sessionListeners = new Map<string, (event: GatewayEvent) => void>();
  private readonly activeAbortControllers = new Map<string, AbortController>();
  /** The turn preferences the desktop keeps until the Gateway owns them. */
  private readonly preferences: { workspacePath?: string } = {};

  /** The connection the desktop holds, created on first use. */
  private ensureTransport(): GatewayTransport {
    if (this.transport) {
      return this.transport;
    }
    const profile = resolveGatewayConnectionProfile();
    const identity = loadOrCreateDesktopDeviceIdentity(DESKTOP_DEVICE_IDENTITY_FILE);
    const transport = new GatewayTransport({
      profile,
      identity,
      clientVersion: __DESKTOP_VERSION__,
    });
    transport.subscribe((event) => this.dispatchEvent(event));
    this.transport = transport;
    transport.start();
    return transport;
  }

  private dispatchEvent(event: GatewayEvent): void {
    const sessionKey = readSessionKey(event.payload);
    const listener = sessionKey ? this.sessionListeners.get(sessionKey) : undefined;
    if (listener) {
      listener(event);
      return;
    }
    for (const candidate of this.sessionListeners.values()) {
      candidate(event);
    }
  }

  /** The URL the desktop talks to. */
  public getGatewayUrl(): string {
    return resolveGatewayConnectionProfile().url;
  }

  /** Opens the connection when it is not open yet. */
  public async probeAndConnect(): Promise<boolean> {
    try {
      const transport = this.ensureTransport();
      await this.waitForConnection(transport);
      return transport.connected;
    } catch (error) {
      this.transportFailure = error instanceof Error ? error : new Error(String(error));
      return false;
    }
  }

  private async waitForConnection(transport: GatewayTransport): Promise<void> {
    if (transport.connected) {
      return;
    }
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      if (transport.connected) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new GatewayUnavailableError(
      `Zavorth Gateway is offline at ${transport.status.url}. Start the Gateway service to use the desktop.`,
    );
  }

  /** Calls a Gateway method and resolves with its payload. */
  public async request<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs = 30_000,
  ): Promise<T> {
    const transport = this.ensureTransport();
    try {
      await this.waitForConnection(transport);
      return await transport.request<T>(method, params ?? {}, { timeoutMs });
    } catch (error) {
      throw toGatewayError(error, method);
    }
  }

  /**
   * Sends a prompt to the Gateway and streams its answer back.
   *
   * The Gateway answers `chat.send` with the run it accepted; the answer
   * itself arrives as `chat` event frames for the subscribed session.
   */
  public async dispatchPrompt(
    payload: GatewayPromptDispatchPayload,
    callbacks: GatewayStreamCallbacks,
  ): Promise<void> {
    const { sessionId } = payload;
    const controller = new AbortController();
    this.activeAbortControllers.set(sessionId, controller);
    const { signal } = controller;

    const transport = this.ensureTransport();
    try {
      await this.waitForConnection(transport);
    } catch (error) {
      this.activeAbortControllers.delete(sessionId);
      throw error;
    }

    this.sessionListeners.set(sessionId, (event) => {
      if (signal.aborted) {
        return;
      }
      this.translateAndEmitStreamFrame(event, sessionId, callbacks);
    });

    const subscriptionId = randomUUID();
    const workContext = buildWorkContext(payload, this.preferences);
    try {
      await transport.request('sessions.messages.subscribe', {
        subscriptionId,
        key: sessionId,
      });

      if (signal.aborted) {
        return;
      }

      await this.applySessionPreferences(transport, sessionId, payload);
      if (signal.aborted) {
        return;
      }

      await transport.request(
        'chat.send',
        {
          sessionKey: sessionId,
          message: payload.prompt,
          idempotencyKey: randomUUID(),
          ...(workContext ? { workContext } : {}),
        },
        { timeoutMs: 60_000 },
      );
    } catch (error) {
      if (!signal.aborted) {
        const failure = error instanceof Error ? error : new Error(String(error));
        callbacks.onError?.(failure);
        callbacks.onChunk({
          sessionId,
          type: 'error',
          content: failure.message,
        });
        throw failure;
      }
    } finally {
      if (signal.aborted) {
        this.cleanupSessionStream(sessionId);
      }
    }
  }

  /**
   * Applies the model and the permission mode the composer chose.
   *
   * The Gateway owns both, as session facts; the desktop cannot decide them.
   */
  private async applySessionPreferences(
    transport: GatewayTransport,
    sessionKey: string,
    payload: GatewayPromptDispatchPayload,
  ): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (payload.modelId) {
      patch.model = payload.modelId;
    }
    if (payload.permissionsMode) {
      patch.permissionMode = toGatewayPermissionMode(payload.permissionsMode);
    }
    if (Object.keys(patch).length === 0) {
      return;
    }
    await transport.request('sessions.patch', { key: sessionKey, ...patch });
  }

  /** Cancels the running turn of a session. */
  public async cancel(sessionId: string): Promise<void> {
    const controller = this.activeAbortControllers.get(sessionId);
    if (controller) {
      controller.abort();
      this.activeAbortControllers.delete(sessionId);
    }
    this.cleanupSessionStream(sessionId);

    const transport = this.transport;
    if (!transport || !transport.connected) {
      return;
    }
    try {
      await transport.request('chat.abort', {
        sessionKey: sessionId,
        userInitiated: true,
      });
    } catch (error) {
      console.error('[GatewayStreamBridge] Failed to abort the session turn:', error);
    }
  }

  private cleanupSessionStream(sessionId: string): void {
    this.sessionListeners.delete(sessionId);
    this.activeAbortControllers.delete(sessionId);
  }

  private translateAndEmitStreamFrame(
    event: GatewayEvent,
    sessionId: string,
    callbacks: GatewayStreamCallbacks,
  ): void {
    if (event.event !== 'chat') {
      return;
    }
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    const state = String(payload.state ?? '');

    switch (state) {
      case 'delta': {
        const deltaText = typeof payload.deltaText === 'string' ? payload.deltaText : '';
        if (deltaText) {
          callbacks.onChunk({ sessionId, type: 'text-delta', content: deltaText });
        }
        break;
      }
      case 'status': {
        // The Gateway reports the preparation phase of a run; the renderer
        // shows it as progress of the running turn.
        callbacks.onChunk({
          sessionId,
          type: 'thought-delta',
          content: String(payload.phase ?? ''),
          metadata: payload,
        });
        break;
      }
      case 'final': {
        callbacks.onChunk({ sessionId, type: 'finish', content: '', metadata: payload });
        this.cleanupSessionStream(sessionId);
        callbacks.onFinish?.();
        break;
      }
      case 'aborted': {
        callbacks.onChunk({
          sessionId,
          type: 'finish',
          content: '',
          metadata: { aborted: true },
        });
        this.cleanupSessionStream(sessionId);
        callbacks.onFinish?.();
        break;
      }
      case 'error': {
        const message = String(payload.error ?? payload.message ?? 'Gateway chat error');
        callbacks.onChunk({ sessionId, type: 'error', content: message });
        this.cleanupSessionStream(sessionId);
        callbacks.onError?.(new Error(message));
        break;
      }
      default:
        break;
    }
  }

  /**
   * Lists the sessions the gateway owns.
   *
   * The gateway holds the roster; the desktop reads it and keeps no second
   * authority over which sessions exist.
   */
  public async listGatewaySessions(): Promise<readonly GatewaySessionSummary[]> {
    const result = await this.request<{ sessions?: readonly GatewaySessionRow[] }>(
      'sessions.list',
      { source: 'sidebar', rowMode: 'sidebar', sortBy: 'updatedAt' },
      15_000,
    );
    const rows = result.sessions ?? [];
    return rows.map((row) => ({
      key: String(row.key ?? ''),
      title: String(row.title ?? row.displayName ?? ''),
      createdAt: Number(row.createdAt ?? row.updatedAt ?? 0),
      updatedAt: Number(row.updatedAt ?? 0),
      permissionMode: typeof row.permissionMode === 'string' ? row.permissionMode : undefined,
      model: typeof row.model === 'string' ? row.model : undefined,
      thinkingLevel:
        typeof row.thinkingLevel === 'string' ? row.thinkingLevel : undefined,
      running: row.status === 'running' || row.status === 'queued',
    }));
  }

  /**
   * Creates a session in the gateway and returns its key.
   *
   * The key is the session's identity on the wire, so the desktop never
   * invents one.
   */
  public async createGatewaySession(
    payload: GatewaySessionCreatePayload,
  ): Promise<string> {
    const result = await this.request<{ key?: string; entry?: { key?: string } }>(
      'sessions.create',
      {
        ...(payload.title ? { displayName: payload.title, titleSource: payload.title } : {}),
        ...(payload.model ? { model: payload.model } : {}),
        ...(payload.thinkingLevel ? { thinkingLevel: payload.thinkingLevel } : {}),
        ...(payload.permissionMode
          ? { permissionMode: toGatewayPermissionMode(payload.permissionMode) }
          : {}),
      },
      15_000,
    );
    const key = result.key ?? result.entry?.key;
    if (!key) {
      throw new GatewayProtocolError('the gateway created a session without a key');
    }
    return key;
  }

  /** Selects the model of a session. */
  public async setModel(sessionKey: string, modelId: string): Promise<boolean> {
    try {
      await this.request('sessions.patch', { key: sessionKey, model: modelId });
      return true;
    } catch {
      return false;
    }
  }

  /** Selects the permission mode of a session. */
  public async setPermission(sessionKey: string, mode: string): Promise<boolean> {
    try {
      await this.request('sessions.patch', {
        key: sessionKey,
        permissionMode: toGatewayPermissionMode(mode),
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Sets the thinking level of a session.
   *
   * The gateway owns the level of a session; the desktop only names the one
   * the operator chose, and the gateway decides whether it can be applied.
   */
  public async setEffort(sessionKey: string, level: string): Promise<boolean> {
    if (!isThinkLevel(level)) {
      return false;
    }
    try {
      await this.request('sessions.patch', { key: sessionKey, thinkingLevel: level });
      return true;
    } catch {
      return false;
    }
  }

  /** Keeps the workspace of the next turn. */
  public async setWorkspace(workspace: { id: string; name: string; path?: string }): Promise<boolean> {
    this.preferences.workspacePath = workspace.path;
    return true;
  }

  /**
   * Reads the runtime facts the Gateway owns.
   *
   * The Gateway keeps the model catalogue and the session facts; the desktop
   * reports them as they are, and reports nothing when the Gateway is silent.
   */
  public async queryRuntimeState(
    sessionKey?: string,
  ): Promise<RuntimeStateSnapshotPayload | null> {
    if (!this.transport?.connected) {
      return null;
    }
    try {
      const models = await this.request<{ models?: unknown }>('models.list', {});
      const modelIds = readModelIds(models);
      const session = sessionKey
        ? await this.request<Record<string, unknown>>('sessions.describe', { key: sessionKey })
        : null;
      const model = readString(session?.model);
      const provider = readString(session?.modelProvider);
      return {
        model: {
          id: model ?? '',
          label: model ?? '',
          provider: provider ?? '',
          connected: modelIds.length > 0,
          connectedModelIds: modelIds,
        },
        effort: {
          level: readString(session?.thinkingLevel) ?? '',
        },
        workspace: {
          id: sessionKey ?? '',
          label: readString(session?.title) ?? '',
          path: readString(session?.cwd) ?? null,
        },
        permissionsMode: readString(session?.permissionMode) ?? '',
      };
    } catch {
      return null;
    }
  }

  /** The status the renderer shows. */
  public getStatus(): GatewayStatusPayload {
    const transport = this.transport;
    const connected = transport?.connected ?? false;
    return {
      connected,
      url: transport?.status.url ?? this.getGatewayUrl(),
      activePort: readPort(this.getGatewayUrl()),
      mode: connected ? 'live-gateway' : 'disconnected',
    };
  }
}

/** Maps the desktop's permission labels to the Gateway's vocabulary. */
function toGatewayPermissionMode(mode: string): string {
  switch (mode) {
    case 'Workspace Auto':
    case 'Auto':
      return 'workspace';
    case 'Guarded':
      return 'guarded';
    case 'Read-only':
    case 'Read Only':
      return 'read-only';
    case 'Full Access':
      return 'full';
    // The Gateway has no plan authority of its own; guarded is the closest one.
    case 'Plan Mode':
      return 'guarded';
    default:
      return mode;
  }
}

/** Builds the work context the Gateway accepts for a desktop turn. */
function buildWorkContext(
  payload: GatewayPromptDispatchPayload,
  preferences: { workspacePath?: string },
): Record<string, unknown> | null {
  const context = payload.elementContext;
  const workspacePath = payload.workspacePath ?? preferences.workspacePath;
  if (!context && !workspacePath) {
    return null;
  }
  return {
    page: 'desktop',
    ...(workspacePath ? { workspace: workspacePath } : {}),
    ...(context
      ? {
          title: context.text,
          selection: context.text,
          detail: {
            selector: context.selector,
            ...(context.outerHtml ? { outerHtml: context.outerHtml } : {}),
          },
        }
      : {}),
  };
}

function readSessionKey(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const sessionKey = (payload as Record<string, unknown>).sessionKey;
  return typeof sessionKey === 'string' && sessionKey.length > 0 ? sessionKey : null;
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function readModelIds(payload: unknown): string[] {
  const models = (payload as { models?: unknown } | null)?.models;
  if (!Array.isArray(models)) {
    return [];
  }
  const ids: string[] = [];
  for (const entry of models) {
    const id = readString((entry as Record<string, unknown> | null)?.id);
    if (id) {
      ids.push(id);
    }
  }
  return ids;
}

function readPort(url: string): number {
  try {
    return Number(new URL(url).port || '0');
  } catch {
    return 0;
  }
}

function toGatewayError(error: unknown, method: string): Error {
  if (error instanceof Error) {
    return error;
  }
  return new GatewayProtocolError(`Gateway call '${method}' failed: ${String(error)}`);
}

export const gatewayStreamBridge = new GatewayStreamBridge();
