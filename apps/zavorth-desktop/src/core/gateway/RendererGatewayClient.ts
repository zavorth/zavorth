// Gateway Client — Renderer (Electron) Implementation
//
// The renderer is a client of the Gateway through the main process: this module
// owns no wire of its own. Every call becomes a canonical v4 request resolved
// by `DesktopGatewayMethodTable` and sent over IPC to the bridge, which speaks
// `@zavorth/gateway-client` (ADR-041). Canonical events arrive already mapped
// to the desktop vocabulary by `GatewayEventMapper`; a canonical event with no
// desktop equivalent is reported, never guessed into one.

import {
  mapCanonicalEvent,
  type DesktopEvent,
  type DesktopEventName,
} from "./canonical/GatewayEventMapper.js";
import { resolveDesktopGatewayMethod } from "./canonical/DesktopGatewayMethodTable.js";
import type { DesktopStoreEventName } from "./canonical/DesktopGatewayTypes.js";

/** Desktop event names this client actually delivers. */
export const SUPPORTED_DESKTOP_EVENTS: readonly DesktopEventName[] = [
  "message.delta",
  "message.complete",
  "room.routed",
  "room.assignment",
  "gateway.ready",
];

export type GatewayConnectionState = "disconnected" | "connecting" | "connected" | "ready";

type DesktopBridgeApi = {
  ipcInvoke(channel: string, ...args: unknown[]): Promise<unknown>;
  ipcSend(channel: string, ...args: unknown[]): Promise<void>;
  ipcOn(channel: string, listener: (...args: unknown[]) => void): () => void;
  ipcOff(channel: string, listener: (...args: unknown[]) => void): void;
};

const getBridgeApi = (): DesktopBridgeApi | null => {
  if (typeof window === "undefined") {
    return null;
  }
  const holder = window as unknown as { zavorthDesktop?: DesktopBridgeApi };
  return holder.zavorthDesktop ?? null;
};

type PendingCall = {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
};

type Unsubscribe = () => void;

/** One correlation id per in-flight call; the bridge answers on the same id. */
const CALL_CHANNEL = "gateway:call";
const RESPONSE_CHANNEL = "gateway:response";
const EVENT_CHANNEL = "gateway:event";
const STATE_CHANNEL = "gateway:state-change";
const CONNECT_CHANNEL = "gateway:connect";
const DISCONNECT_CHANNEL = "gateway:disconnect";
const UNMAPPED_EVENT_CHANNEL = "gateway:unmapped";

export class RendererGatewayClient {
  #api: DesktopBridgeApi | null = null;
  #state: GatewayConnectionState = "disconnected";
  #eventHandlers = new Map<DesktopEventName, Set<(payload: unknown) => void>>();
  #stateHandlers = new Set<(state: GatewayConnectionState) => void>();
  #pending = new Map<string, PendingCall>();
  #listeners: Unsubscribe[] = [];
  #sequence = 0;

  get state(): GatewayConnectionState {
    return this.#state;
  }

  /** Attaches the IPC listeners; safe to call once before the first request. */
  attach(): void {
    if (this.#api || this.#listeners.length > 0) {
      return;
    }
    const api = getBridgeApi();
    if (!api) {
      throw new Error("RendererGatewayClient requires the Electron preload bridge");
    }
    this.#api = api;
    this.#listeners.push(
      api.ipcOn(RESPONSE_CHANNEL, (...args: unknown[]) => {
        this.#handleResponse(args[0]);
      }),
      api.ipcOn(EVENT_CHANNEL, (...args: unknown[]) => {
        this.#handleEvent(args[0]);
      }),
      api.ipcOn(UNMAPPED_EVENT_CHANNEL, (...args: unknown[]) => {
        // A canonical event with no desktop equivalent; kept visible for support.
        this.#handleUnmapped(args[0]);
      }),
      api.ipcOn(STATE_CHANNEL, (...args: unknown[]) => {
        this.#handleState(args[0]);
      }),
    );
  }

  detach(): void {
    for (const unsubscribe of this.#listeners) {
      unsubscribe();
    }
    this.#listeners = [];
    this.#api = null;
    for (const pending of this.#pending.values()) {
      pending.reject(new Error("The gateway client was detached"));
    }
    this.#pending.clear();
    this.#eventHandlers.clear();
    this.#stateHandlers.clear();
  }

  async connect(): Promise<void> {
    const api = this.#api ?? this.#attachOrThrow();
    await api.ipcInvoke(CONNECT_CHANNEL);
    this.#state = "connected";
  }

  async disconnect(): Promise<void> {
    const api = this.#api ?? this.#attachOrThrow();
    await api.ipcInvoke(DISCONNECT_CHANNEL);
    this.#state = "disconnected";
  }

  /** One canonical request over IPC; rejects with the Gateway's own error text. */
  async request(method: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const api = this.#api ?? this.#attachOrThrow();
    const resolved = resolveDesktopGatewayMethod(method, args);
    if (!resolved.ok) {
      throw new Error(
        resolved.reason === "unknown"
          ? `The Gateway does not serve "${method}" on the canonical wire yet.`
          : `The gateway call "${method}" carried no usable params.`,
      );
    }
    const id = `desktop-${(this.#sequence += 1)}`;
    const response = await new Promise<unknown>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      void api.ipcSend(CALL_CHANNEL, {
        id,
        method: resolved.request.method,
        params: resolved.request.params,
      });
    });
    return response;
  }

  /** The desktop surface's own operations, each resolved to one canonical call. */
  listAgents(args: Record<string, unknown> = {}): Promise<unknown> {
    return this.request("listAgents", args);
  }

  listSessions(args: Record<string, unknown> = {}): Promise<unknown> {
    return this.request("listSessions", args);
  }

  createSession(args: Record<string, unknown>): Promise<unknown> {
    return this.request("createSession", args);
  }

  sendMessage(args: Record<string, unknown>): Promise<unknown> {
    return this.request("sendMessage", args);
  }

  getSessionHistory(args: Record<string, unknown>): Promise<unknown> {
    return this.request("getSessionHistory", args);
  }

  subscribeSession(args: Record<string, unknown>): Promise<unknown> {
    return this.request("subscribeSession", args);
  }

  listGroups(args: Record<string, unknown> = {}): Promise<unknown> {
    return this.request("listGroups", args);
  }

  createGroup(args: Record<string, unknown>): Promise<unknown> {
    return this.request("createGroup", args);
  }

  updateGroup(args: Record<string, unknown>): Promise<unknown> {
    return this.request("updateGroup", args);
  }

  sendRoomMessage(args: Record<string, unknown>): Promise<unknown> {
    return this.request("sendRoomMessage", args);
  }

  listApprovals(args: Record<string, unknown> = {}): Promise<unknown> {
    return this.request("listApprovals", args);
  }

  resolveApproval(args: Record<string, unknown>): Promise<unknown> {
    return this.request("resolveApproval", args);
  }

  /** Subscribes to a desktop event; returns its unsubscribe. */
  on(event: DesktopStoreEventName, handler: (payload: unknown) => void): Unsubscribe {
    if (!SUPPORTED_DESKTOP_EVENTS.includes(event)) {
      // Never pretend a subscription exists for an event this client cannot
      // deliver; the caller must not build a feature on it.
      return () => undefined;
    }
    let handlers = this.#eventHandlers.get(event);
    if (!handlers) {
      handlers = new Set();
      this.#eventHandlers.set(event, handlers);
    }
    handlers.add(handler);
    return () => {
      handlers?.delete(handler);
    };
  }

  onStateChange(handler: (state: GatewayConnectionState) => void): Unsubscribe {
    this.#stateHandlers.add(handler);
    return () => {
      this.#stateHandlers.delete(handler);
    };
  }

  #attachOrThrow(): DesktopBridgeApi {
    this.attach();
    if (!this.#api) {
      throw new Error("RendererGatewayClient requires the Electron preload bridge");
    }
    return this.#api;
  }

  #handleResponse(payload: unknown): void {
    const frame = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : null;
    const id = typeof frame?.id === "string" ? frame.id : null;
    const pending = id === null ? undefined : this.#pending.get(id);
    if (!pending) {
      return;
    }
    this.#pending.delete(id as string);
    if (frame?.ok === true) {
      pending.resolve(frame.result);
      return;
    }
    pending.reject(new Error(typeof frame?.error === "string" ? frame.error : "The Gateway call failed"));
  }

  #handleEvent(payload: unknown): void {
    const mapped: DesktopEvent | null = mapCanonicalEvent(payload);
    if (!mapped) {
      this.#handleUnmapped(payload);
      return;
    }
    const handlers = this.#eventHandlers.get(mapped.name);
    for (const handler of handlers ?? []) {
      handler(mapped.payload);
    }
  }

  #handleUnmapped(payload: unknown): void {
    // A canonical event with no desktop equivalent is dropped by contract; the
    // mapper decides that, so there is nothing to invent here.
    void payload;
  }

  #handleState(payload: unknown): void {
    const frame = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : null;
    const state = frame?.state;
    if (state === "ready" || state === "connected" || state === "connecting" || state === "disconnected") {
      this.#state = state;
      for (const handler of this.#stateHandlers) {
        handler(state);
      }
    }
  }
}

let client: RendererGatewayClient | null = null;

/** Process-wide renderer client; the same facade the desktop stores consume. */
export function getRendererGatewayClient(): RendererGatewayClient | null {
  client ??= new RendererGatewayClient();
  return client;
}

export function initializeRendererGatewayClient(): RendererGatewayClient {
  const instance = client ?? new RendererGatewayClient();
  client = instance;
  instance.attach();
  return instance;
}

export async function disconnectRendererGatewayClient(): Promise<void> {
  client?.detach();
  client = null;
}