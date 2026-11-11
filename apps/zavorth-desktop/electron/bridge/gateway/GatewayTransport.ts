import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import {
  GatewayProtocolClient,
  type GatewayProtocolSocket,
  type GatewayProtocolSocketHandlers,
} from '@zavorth/gateway-client/protocol';
import { buildDeviceAuthPayloadV3 } from '@zavorth/gateway-client/device-auth';
import {
  buildGatewayConnectAuth,
  resolveGatewayConnectScopes,
  selectGatewayConnectAuth,
} from '@zavorth/gateway-client/connect-auth';
import {
  GATEWAY_CLIENT_IDS,
  GATEWAY_CLIENT_MODES,
} from '@zavorth/gateway-protocol/client-info';
import { isThinkLevel } from '@zavorth/gateway-protocol/thinking-levels';
import {
  MIN_CLIENT_PROTOCOL_VERSION,
  PROTOCOL_VERSION,
} from '@zavorth/gateway-protocol/version';
import {
  deriveDeviceIdFromPublicKeyPem,
  publicKeyRawBase64UrlFromPem,
  signDevicePayload,
  type DesktopDeviceIdentity,
} from './DeviceIdentity.js';
import type { GatewayConnectionProfile } from './ConnectionProfile.js';

/** The facts the Gateway needs to bind the connection to this installation. */
export interface GatewayTransportOptions {
  readonly profile: GatewayConnectionProfile;
  readonly identity: DesktopDeviceIdentity;
  /** The version the desktop reports to the Gateway. */
  readonly clientVersion: string;
  readonly requestTimeoutMs?: number;
}

/** The connect parameters the desktop signs and sends. */
type DesktopConnectPlan = {
  readonly params: Record<string, unknown>;
};

export interface GatewayTransportStatus {
  readonly connected: boolean;
  readonly connecting: boolean;
  readonly url: string;
  readonly methods: readonly string[];
  readonly events: readonly string[];
  readonly lastError: string | null;
}

/** The Gateway answers a connect with the methods and events it serves. */
type GatewayHello = {
  readonly features?: {
    readonly methods?: readonly string[];
    readonly events?: readonly string[];
  };
};

const CONNECT_HANDSHAKE_TIMEOUT_MS = 10_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

/**
 * The desktop's Gateway transport.
 *
 * The wire protocol, the handshake, the request correlation and the reconnect
 * policy belong to the shared client; this adapter owns the Node socket and
 * the credentials that identify this installation.
 */
export class GatewayTransport {
  private readonly client: GatewayProtocolClient<DesktopConnectPlan>;
  private readonly options: GatewayTransportOptions;
  private methods: readonly string[] = [];
  private events: readonly string[] = [];
  private lastError: string | null = null;

  constructor(options: GatewayTransportOptions) {
    this.options = options;
    this.client = new GatewayProtocolClient<DesktopConnectPlan>({
      createSocket: (handlers) => createNodeSocket(handlers, options.profile.url),
      createRequestId: () => randomUUID(),
      buildConnectPlan: ({ nonce, challengeTs }) => {
        if (!nonce) {
          throw new Error('gateway connect challenge missing nonce');
        }
        const selectedAuth = selectGatewayConnectAuth({
          token: options.profile.token,
          password: options.profile.password,
          deviceToken: options.profile.deviceToken,
        });
        const scopes = resolveGatewayConnectScopes({
          usingStoredDeviceToken: selectedAuth.usingStoredDeviceToken,
          storedScopes: selectedAuth.storedScopes,
          defaultScopes: ['operator.admin'],
        });
        const clientMode = GATEWAY_CLIENT_MODES.UI;
        const clientId = GATEWAY_CLIENT_IDS.GATEWAY_CLIENT;
        const role = 'operator';
        const signedAtMs = challengeTs ?? Date.now();
        const payload = buildDeviceAuthPayloadV3({
          deviceId: options.identity.deviceId,
          clientId,
          clientMode,
          role,
          scopes,
          signedAtMs,
          token: selectedAuth.signatureToken ?? null,
          nonce,
          platform: process.platform,
          deviceFamily: undefined,
        });
        return {
          params: {
            minProtocol: MIN_CLIENT_PROTOCOL_VERSION,
            maxProtocol: PROTOCOL_VERSION,
            client: {
              id: clientId,
              displayName: 'Zavorth Desktop',
              version: options.clientVersion,
              platform: process.platform,
              mode: clientMode,
            },
            scopes,
            auth: buildGatewayConnectAuth(selectedAuth),
            role,
            device: {
              id: deriveDeviceIdFromPublicKeyPem(options.identity.publicKeyPem),
              publicKey: publicKeyRawBase64UrlFromPem(options.identity.publicKeyPem),
              signature: signDevicePayload(options.identity.privateKeyPem, payload),
              signedAt: signedAtMs,
              nonce,
              platform: process.platform,
              deviceFamily: undefined,
            },
          },
        };
      },
      buildConnectParams: (plan) => plan.params,
      handshake: { mode: 'require-challenge', timeoutMs: CONNECT_HANDSHAKE_TIMEOUT_MS },
      reconnect: { initialMs: 500, multiplier: 2, maxMs: 15_000 },
      requestTimeoutMs: options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
      onHello: (hello: GatewayHello) => {
        this.methods = hello.features?.methods ?? [];
        this.events = hello.features?.events ?? [];
        this.lastError = null;
      },
      onConnectError: (error) => {
        this.lastError = error.message;
      },
      onParseError: (error) => {
        this.lastError = error instanceof Error ? error.message : String(error);
      },
      resolveClose: () => ({ retry: true, notify: true }),
    });
  }

  /** Opens the socket and keeps it open until the transport is closed. */
  start(): void {
    this.client.start();
  }

  /** Closes the socket and releases every pending request. */
  stop(): void {
    this.client.stop();
  }

  get connected(): boolean {
    return this.client.connected;
  }

  get status(): GatewayTransportStatus {
    return {
      connected: this.client.connected,
      connecting: this.client.connecting,
      url: this.options.profile.url,
      methods: this.methods,
      events: this.events,
      lastError: this.lastError,
    };
  }

  /**
   * Calls a Gateway method.
   *
   * The Gateway answers a request frame with a response frame; a rejected call
   * surfaces the Gateway's own error shape.
   */
  async request<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    options?: { readonly timeoutMs?: number },
  ): Promise<T> {
    return this.client.request<T>(method, params, options);
  }

  /** Registers a listener for Gateway events and returns the function that removes it. */
  subscribe(listener: (event: { readonly event: string; readonly payload?: unknown }) => void): () => void {
    return this.client.addEventListener(listener);
  }
}

/** Creates the Node socket the shared protocol client drives. */
function createNodeSocket(
  handlers: GatewayProtocolSocketHandlers,
  url: string,
): GatewayProtocolSocket {
  const socket = new WebSocket(url, { handshakeTimeout: CONNECT_HANDSHAKE_TIMEOUT_MS });
  socket.on('open', () => handlers.open());
  socket.on('message', (data) => {
    handlers.message(typeof data === 'string' ? data : data.toString('utf8'));
  });
  socket.on('close', (code, reason) => handlers.close(code, reason.toString()));
  socket.on('error', (error) => handlers.error(error));
  return {
    isOpen: () => socket.readyState === WebSocket.OPEN,
    send: (data) => socket.send(data),
    close: (code, reason) => socket.close(code, reason),
  };
}
