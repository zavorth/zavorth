import { gatewayStatusStore } from '@/core/shell/LayoutBus';
import { rendererLogger } from '../logging/rendererLogger.js';

export interface GatewayHttpResult<T> {
  readonly ok: boolean;
  readonly status: number;
  readonly data: T | null;
  readonly error?: string;
}

const DEFAULT_GATEWAY_ORIGIN = 'http://127.0.0.1:20128';
const DEFAULT_TIMEOUT_MS = 4000;

function readEnvValue(name: string): string | undefined {
  // Node/Jest contexts expose VITE_* values on process.env; browser builds
  // inject them through window globals (checked by callers below).
  return typeof process !== 'undefined' ? process.env[name] : undefined;
}

export function resolveGatewayHttpOrigin(): string {
  const statusUrl = gatewayStatusStore.get()?.url?.trim();
  if (statusUrl) {
    try {
      return new URL(statusUrl.replace(/^ws/i, 'http')).origin;
    } catch (error) { rendererLogger.debug('Ignore malformed runtime status URL and inspect explicit global override.', error); }
  }

  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      __ZAVORTH_GATEWAY_URL__?: string;
      __ZAVORTH_ENV__?: Record<string, string | undefined>;
    };
    const explicit = String(
      win.__ZAVORTH_GATEWAY_URL__ ??
        win.__ZAVORTH_ENV__?.VITE_ZAVORTH_GATEWAY_URL ??
        readEnvValue('VITE_ZAVORTH_GATEWAY_URL') ??
        '',
    ).trim();
    if (explicit) {
      try {
        return new URL(explicit.replace(/^ws/i, 'http')).origin;
      } catch (error) { rendererLogger.debug('Ignore malformed override.', error); }
    }
  } else if (readEnvValue('VITE_ZAVORTH_GATEWAY_URL')) {
    try {
      return new URL(readEnvValue('VITE_ZAVORTH_GATEWAY_URL')!.replace(/^ws/i, 'http')).origin;
    } catch (error) { rendererLogger.debug('Ignore malformed env override.', error); }
  }

  if (
    typeof window !== 'undefined' &&
    /^https?:$/.test(window.location.protocol) &&
    window.location.port
  ) {
    return window.location.origin;
  }

  return DEFAULT_GATEWAY_ORIGIN;
}

export function resolveGatewayAuthToken(): string {
  const metaToken = readEnvValue('VITE_ZAVORTH_GATEWAY_TOKEN');
  if (typeof window === 'undefined') return String(metaToken ?? '').trim();
  const win = window as unknown as {
    __ZAVORTH_SESSION_TOKEN__?: string;
    __ZAVORTH_ENV__?: Record<string, string | undefined>;
  };
  return String(
    win.__ZAVORTH_SESSION_TOKEN__ ??
      win.__ZAVORTH_ENV__?.VITE_ZAVORTH_GATEWAY_TOKEN ??
      metaToken ??
      '',
  ).trim();
}

export function isRemoteGatewayEndpoint(rawUrl?: string | null): boolean {
  const candidate = (rawUrl || resolveGatewayHttpOrigin()).trim();
  if (!candidate) return false;
  try {
    const host = new URL(candidate.replace(/^ws/i, 'http')).hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '[::1]';
  } catch {
    return false;
  }
}

function extractHttpErrorMessage(parsed: unknown, status: number): string {
  if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    if (typeof rec.error === 'string' && rec.error.trim()) return rec.error;
    if (rec.error && typeof rec.error === 'object') {
      const nested = rec.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) return nested.message;
      if (typeof nested.code === 'string' && nested.code.trim()) return nested.code;
    }
    if (typeof rec.message === 'string' && rec.message.trim()) return rec.message;
  }
  return `HTTP ${status}`;
}

let sessionBootstrapPromise: Promise<boolean> | null = null;

async function ensureLocalControlSession(origin: string): Promise<boolean> {
  if (sessionBootstrapPromise) return sessionBootstrapPromise;
  sessionBootstrapPromise = (async () => {
    try {
      const res = await fetch(`${origin}/api/session`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      sessionBootstrapPromise = null;
    }
  })();
  return sessionBootstrapPromise;
}

export async function fetchGatewayHttpJson<T>(
  endpointPath: string,
  init?: RequestInit & { readonly timeoutMs?: number },
): Promise<GatewayHttpResult<T>> {
  if (typeof fetch === 'undefined') {
    return { ok: false, status: 0, data: null, error: 'Fetch API unavailable' };
  }

  const controller = new AbortController();
  const timeoutMs = init?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const token = resolveGatewayAuthToken();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ? (init.headers as Record<string, string>) : {}),
    };
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const origin = resolveGatewayHttpOrigin();
    let res = await fetch(`${origin}${endpointPath}`, {
      ...init,
      credentials: 'include',
      headers,
      signal: controller.signal,
    });

    if (res.status === 401 && !isRemoteGatewayEndpoint(origin) && !token) {
      const bootstrapped = await ensureLocalControlSession(origin);
      if (bootstrapped) {
        res = await fetch(`${origin}${endpointPath}`, {
          ...init,
          credentials: 'include',
          headers,
          signal: controller.signal,
        });
      }
    }

    const text = await res.text();
    let parsed: T | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as T;
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: extractHttpErrorMessage(parsed, res.status),
      };
    }

    return { ok: true, status: res.status, data: parsed };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
