import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Where the desktop reaches the Gateway and with which credential. */
export interface GatewayConnectionProfile {
  /** The WebSocket URL of the Gateway control surface. */
  readonly url: string;
  /** The HTTP base of the same Gateway, for REST endpoints (`/api/*`). */
  readonly httpUrl?: string | undefined;
  /** Shared Gateway secret, when the Gateway is configured with one. */
  readonly token?: string | undefined;
  /** Shared Gateway password, when the Gateway is configured with one. */
  readonly password?: string | undefined;
  /** The device grant the Gateway issued for this installation. */
  readonly deviceToken?: string | undefined;
}

export const ZAVORTH_CONFIG_DIR = path.join(os.homedir(), '.zavorth');
export const DESKTOP_CONNECTION_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-connection.json');
export const DESKTOP_DEVICE_IDENTITY_FILE = path.join(
  ZAVORTH_CONFIG_DIR,
  'desktop-device-identity.json',
);
export const DEFAULT_GATEWAY_PORT = 18789;

type ConnectionFile = {
  readonly url?: unknown;
  readonly httpUrl?: unknown;
  readonly port?: unknown;
  readonly token?: unknown;
  readonly password?: unknown;
  readonly deviceToken?: unknown;
};

function readConnectionFile(filePath: string): ConnectionFile {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? (parsed as ConnectionFile) : {};
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw error;
  }
}

function optionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

/** The Gateway serves its control WebSocket on the root path of its port. */
export function gatewayControlUrl(port: number): string {
  return `ws://127.0.0.1:${port}/`;
}

/**
 * The HTTP base of the same Gateway, for endpoints served over REST
 * (`/api/cron/*` and friends). The control profile is a WebSocket URL, and
 * `fetch` cannot speak `ws:` — the scheme is translated once here instead of
 * at every call site.
 */
export function gatewayHttpBaseUrl(profile: GatewayConnectionProfile): string {
  const explicit = profile.httpUrl?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const url = profile.url.trim();
  if (url.startsWith('wss://')) return `https://${url.slice('wss://'.length).replace(/\/+$/, '')}`;
  if (url.startsWith('ws://')) return `http://${url.slice('ws://'.length).replace(/\/+$/, '')}`;
  return url.replace(/\/+$/, '');
}

/**
 * Resolves the Gateway the desktop talks to.
 *
 * The environment wins over the stored connection so a developer can point the
 * desktop at another Gateway without touching the installation.
 */
export function resolveGatewayConnectionProfile(options?: {
  readonly env?: NodeJS.ProcessEnv;
  readonly connectionFilePath?: string;
}): GatewayConnectionProfile {
  const env = options?.env ?? process.env;
  const file = readConnectionFile(options?.connectionFilePath ?? DESKTOP_CONNECTION_FILE);

  const explicitUrl = optionalString(env.ZAVORTH_GATEWAY_URL) ?? optionalString(file.url);
  const port =
    optionalNumber(env.ZAVORTH_GATEWAY_PORT) ??
    optionalNumber(file.port) ??
    DEFAULT_GATEWAY_PORT;

  return {
    url: explicitUrl ?? gatewayControlUrl(port),
    httpUrl:
      optionalString(env.ZAVORTH_GATEWAY_BASE_URL) ?? optionalString(file.httpUrl) ?? undefined,
    token: optionalString(env.ZAVORTH_GATEWAY_TOKEN) ?? optionalString(file.token),
    password: optionalString(env.ZAVORTH_GATEWAY_PASSWORD) ?? optionalString(file.password),
    deviceToken:
      optionalString(env.ZAVORTH_GATEWAY_DEVICE_TOKEN) ?? optionalString(file.deviceToken),
  };
}
