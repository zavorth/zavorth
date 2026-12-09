import type { LookupAddress } from 'node:dns';
import { Agent, fetch as undiciFetch } from 'undici';
import { assertPublicHttpTargetAllowed } from '../../ai-gateway/lib/security/egressGuard.js';
import { decideSecurityPolicy, formatSecurityPolicyReceipt } from './SecurityPolicyBroker.js';
import { safeParseInt } from '../../ai-gateway/shared/utils/safeParseInt.js';
import { asErrorLike } from '../../utils/errorLike.js';
import { resolvePublicTarget } from './PublicHttpsFetch.js';
import {
  ProviderCertificatePinRegistry,
  type PeerCertificateLike,
} from './ProviderCertificatePinRegistry.js';

interface ReadableStreamLike {
  getReader(): ReadableStreamDefaultReader<Uint8Array>;
}

interface AsyncIterableBody {
  [Symbol.asyncIterator](): AsyncIterableIterator<Uint8Array | string>;
  destroy?(): void;
}

type UndiciRequestInit = Parameters<typeof undiciFetch>[1];

function toUndiciRequestInit(init: RequestInit | undefined, dispatcher: Agent): UndiciRequestInit {
  const base: Record<string, unknown> = init ? { ...init } : {};
  return {
    ...base,
    dispatcher,
    redirect: 'manual',
  } as UndiciRequestInit;
}

function toWebResponse(res: Awaited<ReturnType<typeof undiciFetch>>): Response {
  return res as unknown as Response;
}

function isReadableStreamLike(body: unknown): body is ReadableStreamLike {
  return Boolean(body && typeof body === 'object' && 'getReader' in body && typeof (body as ReadableStreamLike).getReader === 'function');
}

function isAsyncIterableBody(body: unknown): body is AsyncIterableBody {
  return Boolean(body && typeof body === 'object' && Symbol.asyncIterator in body && typeof (body as AsyncIterableBody)[Symbol.asyncIterator] === 'function');
}

export type SafeFetchOptions = {
  serviceName?: string;
  allowPrivateEnvVar?: string;
  allowLoopback?: boolean;
  maxRedirects?: number;
  fetchImpl?: typeof fetch;
  ca?: string | Buffer | Array<string | Buffer>;
  pinRegistry?: ProviderCertificatePinRegistry;
  forceHttps?: boolean;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CROSS_ORIGIN_SENSITIVE_HEADERS = new Set(['authorization', 'cookie', 'proxy-authorization', 'x-api-key']);

export async function safeFetch(
  rawUrl: string | URL,
  init: RequestInit = {},
  options: SafeFetchOptions = {},
): Promise<Response> {
  return safeFetchInternal(String(rawUrl), init, {
    serviceName: options.serviceName || 'Safe fetch',
    allowPrivateEnvVar: options.allowPrivateEnvVar,
    allowLoopback: options.allowLoopback === true,
    maxRedirects: options.maxRedirects ?? 3,
    fetchImpl: options.fetchImpl,
    ca: options.ca,
    pinRegistry: options.pinRegistry || ProviderCertificatePinRegistry.getDefaultRegistry(),
    forceHttps: options.forceHttps ?? true,
    seen: new Set<string>(),
  });
}

async function safeFetchInternal(
  rawUrl: string,
  init: RequestInit,
  context: Required<Pick<SafeFetchOptions, 'serviceName' | 'allowLoopback' | 'maxRedirects' | 'forceHttps'>> & {
    allowPrivateEnvVar?: string;
    fetchImpl?: typeof fetch;
    ca?: string | Buffer | Array<string | Buffer>;
    pinRegistry: ProviderCertificatePinRegistry;
    seen: Set<string>;
  },
): Promise<Response> {
  const isHttpsRequired = context.forceHttps && !context.allowLoopback && !context.allowPrivateEnvVar;
  const parsed = await assertSafeHttpTargetAllowed(rawUrl, {
    allowLoopback: context.allowLoopback,
    allowPrivateEnvVar: context.allowPrivateEnvVar,
    serviceName: context.serviceName,
  });

  if (isHttpsRequired && parsed.protocol !== 'https:') {
    const decision = decideSecurityPolicy({
      surface: 'web-fetch',
      operation: 'validate_scheme',
      target: parsed.toString(),
      blocked: true,
      rule: 'NON_HTTPS_TARGET_BLOCKED',
      reasons: [`${context.serviceName} must use HTTPS (received ${parsed.protocol}).`],
    });
    throw new Error(
      `${context.serviceName} must use HTTPS (received ${parsed.protocol}). ${formatSecurityPolicyReceipt(decision.receipt)}`,
    );
  }

  const normalizedUrl = parsed.toString();
  if (context.seen.has(normalizedUrl)) {
    throw new Error(`${context.serviceName} redirect loop blocked`);
  }
  context.seen.add(normalizedUrl);

  let response: Response;
  const isMockedFetch = typeof globalThis.fetch === 'function' && Boolean((globalThis.fetch as { _isMockFunction?: boolean; mock?: unknown })._isMockFunction || (globalThis.fetch as { mock?: unknown }).mock);
  const activeFetch = context.fetchImpl || (isMockedFetch ? globalThis.fetch : null);
  if (activeFetch) {
    response = await activeFetch(normalizedUrl, {
      ...init,
      redirect: 'manual',
    });
  } else if (parsed.protocol === 'https:' && !context.allowLoopback) {
    // Lock DNS resolution to eliminate TOCTOU rebinding vulnerability
    const lockedTarget = await resolvePublicTarget(normalizedUrl);
    const agent = new Agent({
      connect: {
        ca: context.ca,
        checkServerIdentity: (hostname: string, cert: unknown) => {
          return context.pinRegistry.verifyServerIdentity(
            hostname,
            cert as PeerCertificateLike,
          );
        },
        lookup: (
          _hostname: string,
          options: unknown,
          callback: (
            err: NodeJS.ErrnoException | null,
            address: string | LookupAddress[],
            family?: number,
          ) => void,
        ) => {
          if (options && typeof options === 'object' && (options as { all?: boolean }).all) {
            callback(null, [{ address: lockedTarget.address, family: lockedTarget.family }]);
          } else {
            callback(null, lockedTarget.address, lockedTarget.family);
          }
        },
      },
    });

    const undiciOpts = toUndiciRequestInit(init, agent);
    response = toWebResponse(await undiciFetch(normalizedUrl, undiciOpts));
  } else {
    // Loopback / testing targets:
    const agent = new Agent({
      connect: {
        ca: context.ca,
      },
    });
    const undiciOpts = toUndiciRequestInit(init, agent);
    response = toWebResponse(await undiciFetch(normalizedUrl, undiciOpts));
  }

  if (!REDIRECT_STATUSES.has(response.status)) {
    return response;
  }
  if (context.maxRedirects <= 0) {
    throw new Error(`${context.serviceName} redirect limit exceeded`);
  }

  const location = response.headers.get('location');
  if (!location) {
    return response;
  }

  const nextUrl = new URL(location, parsed);
  const redirectInit = sanitizeRedirectInit(init, parsed, nextUrl, response.status);
  return safeFetchInternal(nextUrl.toString(), redirectInit, {
    ...context,
    maxRedirects: context.maxRedirects - 1,
  });
}

function sanitizeRedirectInit(init: RequestInit, currentUrl: URL, nextUrl: URL, status: number): RequestInit {
  const headers = new Headers(init.headers);
  if (currentUrl.origin !== nextUrl.origin) {
    for (const name of CROSS_ORIGIN_SENSITIVE_HEADERS) headers.delete(name);
  }
  const method = String(init.method || 'GET').toUpperCase();
  const switchToGet = status === 303 || ((status === 301 || status === 302) && method === 'POST');
  if (!switchToGet) return { ...init, headers };
  headers.delete('content-length');
  headers.delete('content-type');
  return { ...init, method: 'GET', headers, body: undefined };
}

async function assertSafeHttpTargetAllowed(
  rawUrl: string,
  options: Pick<SafeFetchOptions, 'serviceName' | 'allowPrivateEnvVar' | 'allowLoopback'>,
): Promise<URL> {
  const serviceName = options.serviceName || 'Safe fetch';
  if (options.allowLoopback) {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch (error: unknown) {
      const decision = decideSecurityPolicy({
        surface: 'web-fetch',
        operation: 'parse_url',
        target: rawUrl,
        blocked: true,
        rule: 'INVALID_HTTP_TARGET',
        reasons: [`${serviceName} URL is invalid.`],
      });
      throw new Error(`${serviceName} URL is invalid. ${formatSecurityPolicyReceipt(decision.receipt)}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      const decision = decideSecurityPolicy({
        surface: 'web-fetch',
        operation: 'validate_scheme',
        target: parsed.toString(),
        blocked: true,
        rule: 'NON_HTTP_TARGET_BLOCKED',
        reasons: [`${serviceName} URL must use http or https.`],
      });
      throw new Error(`${serviceName} URL must use http or https. ${formatSecurityPolicyReceipt(decision.receipt)}`);
    }
    if (isLoopbackHost(parsed.hostname)) {
      decideSecurityPolicy({
        surface: 'web-fetch',
        operation: 'allow_loopback',
        target: parsed.toString(),
        rule: 'LOOPBACK_ALLOWED_BY_CALLER_POLICY',
        reasons: [`${serviceName} explicitly allowed loopback egress for this call.`],
      });
      return parsed;
    }
  }

  try {
    const parsed = await assertPublicHttpTargetAllowed(rawUrl, {
      allowPrivateEnvVar: options.allowPrivateEnvVar,
      serviceName: options.serviceName,
    });
    decideSecurityPolicy({
      surface: 'web-fetch',
      operation: 'public_egress',
      target: parsed.toString(),
      rule: 'PUBLIC_HTTP_TARGET_ALLOWED',
      reasons: [`${serviceName} target passed DNS/IP egress policy.`],
    });
    return parsed;
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const message = error instanceof Error ? err.message : String(error);
    const decision = decideSecurityPolicy({
      surface: 'web-fetch',
      operation: 'public_egress',
      target: rawUrl,
      blocked: true,
      risk: 'forbidden',
      rule: 'PRIVATE_OR_UNSAFE_HTTP_TARGET_BLOCKED',
      reasons: [message],
    });
    throw new Error(`${message} ${formatSecurityPolicyReceipt(decision.receipt)}`);
  }
}

function isLoopbackHost(hostname: string): boolean {
  const normalized = String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  return (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized === '127.0.0.1' ||
    normalized.startsWith('127.') ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:1'
  );
}

export async function readSafeJsonResponse<T>(
  response: Response,
  serviceLabel: string,
  maxBytes = 16 * 1024 * 1024,
): Promise<T> {
  const contentLengthHeader = response.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const contentLength = safeParseInt(contentLengthHeader, 0);
    if (!isNaN(contentLength) && contentLength > maxBytes) {
      throw new Error(
        `Egress response size limit exceeded: ${serviceLabel} returned a content-length of ${contentLength} bytes, which exceeds the max allowed limit of ${maxBytes} bytes.`,
      );
    }
  }

  if (!response.body) {
    const text = await response.text();
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > maxBytes) {
      throw new Error(
        `Egress response size limit exceeded: ${serviceLabel} body size ${bytes} bytes exceeds the max allowed limit of ${maxBytes} bytes.`,
      );
    }
    return JSON.parse(text) as T;
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const responseBody: unknown = response.body;

  if (isReadableStreamLike(responseBody)) {
    const reader = responseBody.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          totalBytes += value.length;
          if (totalBytes > maxBytes) {
            await reader.cancel();
            throw new Error(
              `Egress response size limit exceeded: ${serviceLabel} stream exceeded the max allowed limit of ${maxBytes} bytes.`,
            );
          }
          chunks.push(value);
        }
      }
    } finally {
      reader.releaseLock();
    }
  } else if (isAsyncIterableBody(responseBody)) {
    const stream = responseBody;
    for await (const chunk of stream) {
      const buf = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk;
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        if (typeof stream.destroy === 'function') {
          stream.destroy();
        }
        throw new Error(
          `Egress response size limit exceeded: ${serviceLabel} stream exceeded the max allowed limit of ${maxBytes} bytes.`,
        );
      }
      chunks.push(buf);
    }
  } else {
    const text = await response.text();
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > maxBytes) {
      throw new Error(
        `Egress response size limit exceeded: ${serviceLabel} body size ${bytes} bytes exceeds the max allowed limit of ${maxBytes} bytes.`,
      );
    }
    return JSON.parse(text) as T;
  }

  const concatenated = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    concatenated.set(chunk, offset);
    offset += chunk.length;
  }

  const decoder = new TextDecoder('utf-8');
  const text = decoder.decode(concatenated);
  return JSON.parse(text) as T;
}
