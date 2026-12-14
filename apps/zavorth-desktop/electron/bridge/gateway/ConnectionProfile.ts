import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SshProfileConfig } from '../../../src/core/contracts/IpcContracts.js';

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

export type { SshProfileConfig };

const REMOTE_HEADER_NAME_RE = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const FORBIDDEN_REMOTE_HEADER_NAMES = new Set([
  'authorization',
  'connection',
  'content-length',
  'content-type',
  'cookie',
  'host',
  'origin',
  'referer',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-zavorth-session-token',
]);

const RESERVED_REMOTE_PROFILES = new Set(['zavorth', 'test', 'tmp', 'root', 'sudo']);

/**
 * Canonical remote base URL: scheme-less pastes gain http://, hash/query are
 * dropped, trailing slashes stripped. Only http/https survive.
 */
export function normalizeRemoteBaseUrl(rawUrl: string): string {
  let value = String(rawUrl || '').trim();

  if (!value) {
    throw new Error('Remote gateway URL is required.');
  }

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    value = `http://${value}`;
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch (error) {
    throw new Error(`Remote gateway URL is not valid: ${error instanceof Error ? error.message : String(error)}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Remote gateway URL must be http:// or https://, got ${parsed.protocol}`);
  }

  parsed.hash = '';
  parsed.search = '';
  parsed.pathname = parsed.pathname.replace(/\/+$/, '');

  return parsed.toString().replace(/\/+$/, '');
}

export function buildGatewayWsUrl(baseUrl: string, token: string): string {
  const parsed = new URL(baseUrl);
  const wsScheme = parsed.protocol === 'https:' ? 'wss' : 'ws';
  const prefix = parsed.pathname.replace(/\/+$/, '');
  return `${wsScheme}://${parsed.host}${prefix}/api/ws?token=${encodeURIComponent(token)}`;
}

/** Numeric HTTP status attached to a structured error, NaN when absent. */
export function readStatusCode(error: unknown): number {
  return Number(error && typeof error === 'object' ? (error as { statusCode?: unknown }).statusCode : NaN);
}

/** True only when a gateway explicitly rejected the current OAuth session. */
export function isGatewayAuthRejection(error: unknown): boolean {
  if (error && typeof error === 'object' && (error as { needsOauthLogin?: unknown }).needsOauthLogin === true) {
    return true;
  }

  const statusCode = readStatusCode(error);

  return statusCode === 401 || statusCode === 403;
}

export class GatewayTicketFailureError extends Error {
  readonly needsOauthLogin?: true;
  readonly isReauthRequired?: true;
  readonly statusCode?: number;

  constructor(message: string, options: { needsOauthLogin?: boolean; statusCode?: number; cause?: unknown } = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'GatewayTicketFailureError';
    if (options.needsOauthLogin) {
      this.needsOauthLogin = true;
      this.isReauthRequired = true;
    }
    if (options.statusCode !== undefined && Number.isInteger(options.statusCode)) {
      this.statusCode = options.statusCode;
    }
  }
}

/**
 * Wrap a ticket-mint failure: auth rejections become the sign-in copy tagged
 * `needsOauthLogin` + `isReauthRequired` (a confirmed reauth failure, not a
 * hint — the boot is marked non-retryable); structured HTTP status survives
 * the wrapper for downstream classification.
 */
export function gatewayTicketFailure(error: unknown, authMessage: string, transportMessage: string): GatewayTicketFailureError {
  const needsOauthLogin = isGatewayAuthRejection(error);
  const sourceStatus = readStatusCode(error);

  return new GatewayTicketFailureError(needsOauthLogin ? authMessage : transportMessage, {
    ...(needsOauthLogin ? { needsOauthLogin: true } : {}),
    ...(Number.isInteger(sourceStatus) ? { statusCode: sourceStatus } : {}),
    cause: error,
  });
}

export function buildGatewayWsUrlWithTicket(baseUrl: string, ticket: string): string {
  const parsed = new URL(baseUrl);
  const wsScheme = parsed.protocol === 'https:' ? 'wss' : 'ws';
  const prefix = parsed.pathname.replace(/\/+$/, '');
  return `${wsScheme}://${parsed.host}${prefix}/api/ws?ticket=${encodeURIComponent(ticket)}`;
}

/** Coerce a remote auth mode to one of the two supported values ('token' default). */
export function normAuthMode(mode: unknown): 'token' | 'oauth' {
  return mode === 'oauth' ? 'oauth' : 'token';
}

function sanitizeRemoteHeaderValue(value: unknown): string {
  return String(value ?? '')
    .replace(/[\r\n]+/g, '')
    .trim();
}

/**
 * Sanitize per-connection remote headers to plain values: valid token names
 * only, hop-by-hop/credential headers dropped, CR/LF stripped from values
 * (clipboard pastes of access-proxy tokens routinely carry a trailing
 * newline, and bare CR/LF in a value is a request-splitting vector).
 */
export function normalizeRemoteHeaders(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const out: Record<string, string> = {};

  for (const [name, secret] of Object.entries(raw)) {
    const headerName = String(name ?? '').trim();
    const lower = headerName.toLowerCase();

    if (!headerName || !REMOTE_HEADER_NAME_RE.test(headerName) || FORBIDDEN_REMOTE_HEADER_NAMES.has(lower)) {
      continue;
    }

    if (typeof secret === 'string') {
      const value = sanitizeRemoteHeaderValue(secret);
      if (value) {
        out[headerName] = value;
      }
      continue;
    }

    if (secret && typeof secret === 'object') {
      const record = secret as Record<string, unknown>;
      const encoding = String(record.encoding ?? '');
      const value = sanitizeRemoteHeaderValue(record.value);
      if (value && (encoding === 'safeStorage' || encoding === 'plain' || !encoding)) {
        out[headerName] = value;
      }
    }
  }

  return out;
}

export function remoteRequestMatchesBaseUrl(requestUrl: string, baseUrl: string): boolean {
  try {
    const request = new URL(requestUrl);
    const base = new URL(baseUrl);
    const basePath = base.pathname.replace(/\/+$/, '');

    const requestProtocol =
      request.protocol === 'ws:' ? 'http:' : request.protocol === 'wss:' ? 'https:' : request.protocol;
    const baseProtocol = base.protocol === 'ws:' ? 'http:' : base.protocol === 'wss:' ? 'https:' : base.protocol;

    if (requestProtocol !== baseProtocol || request.host !== base.host) {
      return false;
    }

    return !basePath || request.pathname === basePath || request.pathname.startsWith(`${basePath}/`);
  } catch {
    return false;
  }
}

/**
 * Normalize an SSH endpoint record: tolerates pasted "ssh user@host" commands,
 * user@host prefixes, [host]:port and host:port spellings. Explicit port wins
 * over parsed port; default port 22 is omitted from the result.
 */
export function normalizeSshConfig(entry: unknown): SshProfileConfig | null {
  if (!entry || typeof entry !== 'object') {
    return null;
  }

  const record = entry as Record<string, unknown>;
  let host = String(record.host ?? '').trim().replace(/^ssh\s+/i, '').trim();

  if (!host) {
    return null;
  }

  let parsedUser: string | undefined;
  let parsedPort: number | undefined;
  const at = host.indexOf('@');

  if (at > 0) {
    parsedUser = host.slice(0, at);
    host = host.slice(at + 1);
  }

  const bracketed = /^\[([^\]]+)](?::(\d+))?$/.exec(host);

  if (bracketed) {
    host = bracketed[1] ?? host;
    if (bracketed[2]) {
      parsedPort = Number(bracketed[2]);
    }
  } else if ((host.match(/:/g) || []).length === 1) {
    const [name, rawPort] = host.split(':');
    if (name && rawPort !== undefined && /^\d+$/.test(rawPort)) {
      host = name;
      parsedPort = Number(rawPort);
    }
  }

  if (!host) {
    return null;
  }

  const user = String(record.user ?? '').trim() || parsedUser || '';
  const rawExplicitPort = String(record.port ?? '').trim();
  const explicitPort = /^\d+$/.test(rawExplicitPort) ? Number(rawExplicitPort) : null;
  const port = explicitPort ?? parsedPort;

  const identityFile = String(record.identityFile ?? record.keyPath ?? '').trim();
  const remotePath = String(record.remotePath ?? record.remoteZavorthPath ?? '').trim();
  const remoteProfile = String(record.remoteProfile ?? '').trim();

  return {
    host,
    ...(user ? { user } : {}),
    ...(port !== null && port !== undefined && Number.isInteger(port) && port > 0 && port <= 65535 && port !== 22
      ? { port }
      : {}),
    ...(identityFile ? { identityFile } : {}),
    ...(remotePath ? { remotePath } : {}),
    ...(remoteProfile && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(remoteProfile) && !RESERVED_REMOTE_PROFILES.has(remoteProfile)
      ? { remoteProfile }
      : {}),
  };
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
