import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';

import type { SecureStorageService } from '../../../application/services/SecureStorageService.js';
import { McpOAuthManager } from './McpOAuthManager.js';
import { buildChildProcessEnv } from '../../../domain/security/ChildProcessEnv.js';
import { logger } from '../../../logger.js';

export function buildMcpChildEnv(
  explicitEnv: Record<string, string> = {},
  allowedEnv: string[] = [],
  hostEnv: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  return buildChildProcessEnv({ explicitEnv, allowedEnv, hostEnv });
}

export type McpTransportKind = 'stdio' | 'streamable-http' | 'sse';

export type McpServerOAuthSpec = {
  tokenPath: string;
  clientId: string;
  clientSecret?: string;
  tokenEndpoint: string;
  scopes?: string[];
};

export type McpServerSpec = {
  id: string;
  label?: string | null;
  transport?: McpTransportKind | null;
  command?: string | null;
  args?: string[];
  env?: Record<string, string>;
  allowedEnv?: string[];
  url?: string | null;
  headers?: Record<string, string>;
  headerRefs?: Record<string, string>;
  oauth?: McpServerOAuthSpec;
  connectTimeoutMs?: number;
};

export type McpTransportFactoryOptions = {
  secureStorage?: Pick<SecureStorageService, 'readSecret' | 'writeSecret'>;
  oauthTokenResolver?: (serverId: string) => Promise<string | null>;
};

export class McpTransportFactory {
  private readonly secureStorage: Pick<SecureStorageService, 'readSecret' | 'writeSecret'> | null;
  private readonly oauthTokenResolver?: (serverId: string) => Promise<string | null>;
  private readonly oauthManagers = new Map<string, McpOAuthManager>();

  public constructor(options: McpTransportFactoryOptions = {}) {
    this.secureStorage = options.secureStorage || null;
    this.oauthTokenResolver = options.oauthTokenResolver;
  }

  private async resolveOAuthToken(spec: McpServerSpec): Promise<string | null> {
    if (this.oauthTokenResolver) {
      return this.oauthTokenResolver(spec.id);
    }
    if (!spec.oauth?.tokenEndpoint) {
      return null;
    }
    const manager = new McpOAuthManager({
      tokenPath: spec.oauth.tokenPath,
      clientId: spec.oauth.clientId,
      clientSecret: spec.oauth.clientSecret ?? '',
      tokenEndpoint: spec.oauth.tokenEndpoint,
      scopes: spec.oauth.scopes || [],
    });
    this.oauthManagers.set(spec.id, manager);
    const tokens = await manager.getAccessToken();
    return tokens.accessToken || null;
  }

  public resolveHeaders(spec: McpServerSpec): Record<string, string> {
    const headers: Record<string, string> = { ...(spec.headers || {}) };
    for (const [headerName, ref] of Object.entries(spec.headerRefs || {})) {
      const secret = this.secureStorage?.readSecret(ref);
      if (typeof secret === 'string' && secret) {
        headers[headerName] = secret;
      } else {
        logger.warn(`[McpTransportFactory] vault reference missing for header "${headerName}" (ref=${ref})`);
      }
    }
    return headers;
  }

  public async create(spec: McpServerSpec): Promise<Transport> {
    const kind: McpTransportKind = spec.transport || 'stdio';
    if (kind === 'stdio') {
      const command = String(spec.command || '').trim();
      if (!command) {
        throw new Error(`MCP server ${spec.id} requires a command for stdio transport.`);
      }
      return new StdioClientTransport({
        command,
        args: spec.args || [],
        env: buildMcpChildEnv(spec.env || {}, spec.allowedEnv || []) as never,
      } as unknown as ConstructorParameters<typeof StdioClientTransport>[0]);
    }

    if (!spec.url) {
      throw new Error(`MCP server ${spec.id} requires a URL for ${kind} transport.`);
    }
    const url = new URL(spec.url);
    const headers = this.resolveHeaders(spec);
    if (!headers.Authorization) {
      const token = await this.resolveOAuthToken(spec);
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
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

export function isHttpTransport(kind: McpTransportKind): boolean {
  return kind === 'streamable-http' || kind === 'sse';
}

export type McpReconnectPolicy = {
  enabled: boolean;
  initialDelayMs: number;
  maxDelayMs: number;
  maxAttempts: number;
  jitterRatio: number;
};

export function computeReconnectDelay(policy: McpReconnectPolicy, attempt: number): number {
  if (attempt <= 0) return policy.initialDelayMs;
  const base = policy.initialDelayMs * Math.pow(2, attempt);
  const jitterSpan = base * policy.jitterRatio;
  const jitter = (Math.random() * 2 - 1) * jitterSpan;
  return Math.min(policy.maxDelayMs, Math.max(0, Math.round(base + jitter)));
}

export async function withMcpReconnect<T>(
  policy: McpReconnectPolicy,
  work: () => Promise<T>,
  onAttempt?: (attempt: number, error: unknown) => void,
): Promise<T> {
  let lastError: unknown = new Error('mcp_work_failed_before_first_attempt');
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
