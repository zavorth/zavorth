/**
 * Canonical Gateway transport for the desktop main process.
 *
 * The main process owns the single connection to the Gateway, and that
 * connection is the official `@zavorth/gateway-client` (ADR-041): the v4
 * handshake, reconnection, device identity and request protocol all come from
 * the package that owns them. This module adds only what the desktop needs on
 * top of it — the desktop's event vocabulary and a lifecycle surface for the
 * IPC bridge — and nothing here implements a wire of its own.
 */
import {
  GATEWAY_CLIENT_IDS,
  GATEWAY_CLIENT_MODES,
} from "@zavorth/gateway-protocol/client-info";
import type { EventFrame, HelloOk } from "@zavorth/gateway-protocol/frame-guards";
import { GatewayClient, type GatewayClientOptions } from "@zavorth/gateway-client";
import {
  buildGatewayReadyEvent,
  mapCanonicalEvent,
  type DesktopEvent,
} from "../../../src/core/gateway/canonical/GatewayEventMapper.js";

export type CanonicalTransportState = "idle" | "starting" | "connected" | "ready" | "stopped";

export type CanonicalTransportOptions = {
  readonly url: string;
  readonly token?: string;
  readonly desktopVersion: string;
  /** Platform string (`process.platform`) used for the canonical client id. */
  readonly platform: string;
  readonly onStateChange?: (state: CanonicalTransportState) => void;
  /** Desktop-vocabulary event, already mapped from a canonical frame. */
  readonly onDesktopEvent?: (event: DesktopEvent) => void;
  /** Canonical frame with no desktop equivalent; callers may log or ignore. */
  readonly onUnmappedEvent?: (frame: EventFrame) => void;
  readonly onConnectError?: (error: Error) => void;
};

/** The native desktop app ids the Gateway trusts as UI clients. */
function resolveDesktopClientId(platform: string): string {
  if (platform === "darwin") {
    return GATEWAY_CLIENT_IDS.MACOS_APP;
  }
  if (platform === "linux") {
    return GATEWAY_CLIENT_IDS.LINUX_APP;
  }
  return GATEWAY_CLIENT_IDS.GATEWAY_CLIENT;
}

export class CanonicalGatewayTransport {
  private readonly options: CanonicalTransportOptions;
  private client: GatewayClient | null = null;
  private helloOk: HelloOk | null = null;
  #state: CanonicalTransportState = "idle";

  constructor(options: CanonicalTransportOptions) {
    this.options = options;
  }

  get state(): CanonicalTransportState {
    return this.#state;
  }

  get capabilities(): HelloOk | null {
    return this.helloOk;
  }

  #setState(state: CanonicalTransportState): void {
    if (this.#state !== state) {
      this.#state = state;
      this.options.onStateChange?.(state);
    }
  }

  /** Creates and starts the canonical client; safe to call once. */
  async start(): Promise<void> {
    if (this.client) {
      return;
    }
    this.#setState("starting");
    const clientOptions: GatewayClientOptions = {
      url: this.options.url,
      ...(this.options.token ? { token: this.options.token } : {}),
      clientName: resolveDesktopClientId(this.options.platform),
      clientVersion: this.options.desktopVersion,
      platform: this.options.platform,
      mode: GATEWAY_CLIENT_MODES.UI,
      role: "operator",
      scopes: ["operator.read", "operator.write"],
      onEvent: (frame: EventFrame) => this.#handleEvent(frame),
      onHelloOk: (hello: HelloOk) => {
        this.helloOk = hello;
        this.#setState("ready");
        // The handshake answer is the readiness signal: publish it in the
        // desktop vocabulary instead of leaving stores to infer readiness.
        const ready = buildGatewayReadyEvent(hello);
        if (ready) {
          this.options.onDesktopEvent?.(ready);
        }
      },
      onConnectError: (error: Error) => {
        this.options.onConnectError?.(error);
      },
    };
    this.client = new GatewayClient(clientOptions);
    await this.client.start();
    this.#setState("connected");
  }

  /** Issues one canonical v4 request. */
  async request<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    const client = this.client;
    if (!client) {
      throw new Error("Canonical Gateway transport is not started");
    }
    return client.request<T>(method, params ?? {});
  }

  async stop(): Promise<void> {
    const client = this.client;
    this.client = null;
    this.helloOk = null;
    this.#setState("stopped");
    if (client) {
      await client.stop();
    }
  }

  #handleEvent(frame: EventFrame): void {
    const mapped = mapCanonicalEvent(frame as unknown);
    if (mapped) {
      this.options.onDesktopEvent?.(mapped);
      return;
    }
    this.options.onUnmappedEvent?.(frame);
  }
}