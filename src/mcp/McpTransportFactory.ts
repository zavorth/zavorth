import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';

import type { SecureStorageService } from '../services/SecureStorageService.js';
import { asErrorLike } from '../utils/errorLike.js';
import { logger } from '../logger.js';

export type McpTransportKind = 'stdio' | 'streamable-http' | 'sse';

export type McpServerSpec = {
  id: string;
  label?: string | null;
  transport?: McpTransportKind | null;
  command?: string | null;
  args?: string[];
  env?: Record<string, string>;
  allowedEnv?: string[];
  url?: string | null;
  /** Plain headers are NOT persisted; secrets must come from vault refs. */
  headers?: Record<string, string>;
  /** Maps header name -> vault reference (e.g. "capability.github.token"). */
  headerRefs?: Record<string, string>;
  connectTimeoutMs?: number;
  reconnect?: {
    enabled: boolean;
    initialDelayMs: number;
    maxDelayMs: number;
    maxAttempts: number;
    jitterRatio: number;
  };
};

export type McpTransportFactoryOptions = {
  secureStorage?: Pick<SecureStorageService, 'readSecret' | 'writeSecret'>;
  loggerSink?: (line: string) => void;
};

function isHttpTransport(kind: McpTransportKind): boolean {
  return kind === 'streamable-http' || kind === 'sse';
}

export class McpTransportFactory {
  private readonly secureStorage: Pick<SecureStorageService, 'readSecret' | 'writeSecret'> | null;

  public constructor(options: McpTransportFactoryOptions = {}) {
    this.secureStorage = options.secureStorage || null;
  }

  public resolveHeaders(spec: McpServerSpec): Record<string, string> {
    const headers: Record<string, string> = { ...(spec.headers || {}) };
    for (const [headerName, ref] of Object.entries(spec.headerRefs || {})) {
      const secret = this.secureStorage?.readSecret(ref);
      if (typeof secret === 'string' && secret) {
        headers[headerName] = secret;
      } else {
        logger.warn(`[McpTransportFactory] vault reference missing for header ${headerName} (ref=${ref})`);
      }
    }
    return headers;
  }

  public create(spec: McpServerSpec): Transport {
    const kind: McpTransportKind = spec.transport || 'stdio';
    if (kind === 'stdio') {
      const command = String(spec.command || '').trim();
      if (!command) {
        throw new Error(`MCP server ${spec.id} requires a command for stdio transport.`);
      }
      return new StdioClientTransport({
        command,
        args: spec.args || [],
        env: spec.env,
      } as ConstructorParameters<typeof StdioClientTransport>[0]);
    }

    if (!spec.url) {
      throw new Error(`MCP server ${spec.id} requires a URL for ${kind} transport.`);
    }
    const url = new URL(spec.url);
    const headers = this.resolveHeaders(spec);
    const requestInit: RequestInit = Object.keys(headers).length > 0 ? { headers } : {};

    if (kind === 'streamable-http') {
      return new StreamableHTTPClientTransport(url, { requestInit });
    }
    if (kind === 'sse') {
      logger.warn(`[McpTransportFactory] server ${spec.id} uses legacy SSE transport; prefer streamable-http.`);
      return new SSEClientTransport(url, { requestInit });
    }
    throw new Error(`Unsupported MCP transport kind: ${kind}`);
  }
}

export function createMcpTransport(spec: McpServerSpec, options?: McpTransportFactoryOptions): Transport {
  return new McpTransportFactory(options).create(spec);
}

export { isHttpTransport };

export type McpReconnectPolicy = {
  enabled: boolean;
  initialDelayMs: number;
  maxDelayMs: number;
  maxAttempts: number;
  jitterRatio: number;
};

export function computeReconnectDelay(policy: McpReconnectPolicy, attempt: number): number {
  if (attempt <= 0) return policy.initialDelayMs;
  const base = Math.min(policy.initialDelayMs * Math.pow(2, attempt), policy.maxDelayMs);
  const jitterSpan = base * policy.jitterRatio;
  const jitter = (Math.random() * 2 - 1) * jitterSpan;
  return Math.max(0, Math.round(base + jitter));
}

export async function withMcpReconnect<T>(
  policy: McpReconnectPolicy,
  work: () => Promise<T>,
  onAttempt?: (attempt: number, error: unknown) => void,
): Promise<T> {
  let lastError: unknown = new Error('operation_failed');
  for (let attempt = 0; attempt <= policy.maxAttempts; attempt++) {
    try {
      return await work();
    } catch (error: unknown) {
      lastError = error;
      onAttempt?.(attempt, error);
      if (attempt >= policy.maxAttempts) break;
      const delay = computeReconnectDelay(policy, attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
