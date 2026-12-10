import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../../../shared/config/index.js';
import { McpManagementService } from '../../ecosystem/mcp/McpManagementService.js';
import { McpManifestWriterService } from '../../ecosystem/mcp/McpManifestWriterService.js';
import type { McpServerManifestEntry } from '../../ecosystem/mcp/McpManifest.js';
import { McpCostCapService } from '../../ecosystem/mcp/McpCostCapService.js';
import { McpCostEstimateRegistry } from '../../ecosystem/mcp/McpCostEstimateRegistry.js';
import { logger } from '../../../logger.js';

export type McpControlToolSummary = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
  readonly estimatedCostUsd?: number;
  readonly costUnit?: 'call' | 'token' | 'byte';
};

export type McpControlServerSummary = {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'connecting' | 'disconnected' | 'error';
  readonly tools: readonly McpControlToolSummary[];
  readonly transport: 'stdio' | 'sse' | 'websocket';
  readonly rawTransport?: 'stdio' | 'streamable-http' | 'sse';
  readonly command?: string | null;
  readonly args?: readonly string[];
  readonly url?: string | null;
  readonly enabled?: boolean;
  readonly oauthConfigured?: boolean;
  readonly oauthAuthorized?: boolean;
  readonly lastError?: string | null;
};

export type McpProbeResult = {
  readonly ok: boolean;
  readonly serverId: string;
  readonly status: 'online' | 'offline';
  readonly latencyMs: number;
  readonly toolCount: number;
  readonly serverVersion: string | null;
  readonly error: string | null;
  readonly tools: readonly McpControlToolSummary[];
};

export type McpOAuthTransactionStatus = 'pending' | 'authorized' | 'failed' | 'cancelled' | 'expired';

type PendingMcpOAuthTransaction = {
  sessionId: string;
  serverId: string;
  state: string;
  codeVerifier: string;
  redirectUri: string;
  authorizeUrl: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  status: McpOAuthTransactionStatus;
  error: string | null;
  createdAt: number;
  expiresAt: number;
};

type SpendApprovalEntry = {
  id: string;
  sessionId: string;
  serverId: string;
  toolName: string;
  estimatedCostUsd: number;
  approved: boolean;
  scope: 'once' | 'session' | 'duration' | 'always';
  receiptId: string;
  decidedAt: number;
};

export type McpControlDeps = {
  manifestPath?: string;
  runtimeStatePath?: string;
  tokensDir?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  probeServer?: (entry: McpServerManifestEntry) => Promise<McpProbeResult>;
  costCapService?: McpCostCapService;
  costEstimateRegistry?: McpCostEstimateRegistry;
  sendEvent?: (type: string, payload: unknown) => void;
};

const mcpOAuthSpecSchema = z.object({
  authorizeUrl: z.string().url().optional(),
  tokenEndpoint: z.string().url(),
  clientId: z.string().trim().min(1),
  clientSecret: z.string().optional(),
  scopes: z.array(z.string()).optional(),
  tokenPath: z.string().optional(),
});

const mcpAddOrUpdateSchema = z
  .object({
    id: z.string().trim().optional(),
    name: z.string().trim().optional(),
    transport: z.enum(['stdio', 'streamable-http', 'sse', 'websocket']).optional(),
    command: z.string().optional(),
    args: z.array(z.string()).optional(),
    env: z.record(z.string(), z.string()).optional(),
    allowedEnv: z.array(z.string()).optional(),
    url: z.string().optional(),
    headers: z.record(z.string(), z.string()).optional(),
    headerRefs: z.record(z.string(), z.string()).optional(),
    capability: z.string().optional(),
    enabled: z.boolean().optional(),
    oauth: mcpOAuthSpecSchema.optional(),
  })
  .strict();

const oauthStartSchema = z.object({
  serverId: z.string().trim().min(1),
  client_redirect_uri: z.string().optional(),
  redirectUri: z.string().optional(),
  authorizeUrl: z.string().url().optional(),
  tokenEndpoint: z.string().url().optional(),
  clientId: z.string().trim().min(1).optional(),
  clientSecret: z.string().optional(),
  scopes: z.array(z.string()).optional(),
});

const oauthCallbackSchema = z.object({
  sessionId: z.string().trim().min(1),
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
  iss: z.string().optional(),
});

const DEFAULT_OAUTH_TTL_MS = 5 * 60 * 1000;

function normalizeServerId(raw: string | undefined): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function toWireTransport(raw: McpServerManifestEntry['transport']): 'stdio' | 'sse' | 'websocket' {
  if (raw === 'sse' || raw === 'streamable-http') return 'sse';
  return 'stdio';
}

function toManifestTransport(raw: string | undefined): 'stdio' | 'streamable-http' | 'sse' {
  if (raw === 'sse') return 'sse';
  if (raw === 'streamable-http' || raw === 'websocket') return 'streamable-http';
  return 'stdio';
}

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function timingSafeMatch(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function isLoopbackRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:') return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
  } catch {
    return false;
  }
}

function tokenFileForServer(tokensDir: string, serverId: string): string {
  const safeId = serverId.replace(/[^a-zA-Z0-9._-]+/g, '_');
  return path.join(tokensDir, `${safeId}-tokens.json`);
}

function hasStoredToken(tokensDir: string, serverId: string): boolean {
  const filePath = tokenFileForServer(tokensDir, serverId);
  if (!fs.existsSync(filePath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { accessToken?: unknown };
    return typeof parsed.accessToken === 'string' && parsed.accessToken.length > 0;
  } catch {
    return false;
  }
}

function writeStoredToken(
  tokensDir: string,
  serverId: string,
  payload: {
    accessToken: string;
    refreshToken?: string;
    expiresIn?: number;
    tokenType?: string;
    scope?: string;
    clientId: string;
    scopes: string[];
  },
  nowMs: number,
): string {
  fs.mkdirSync(tokensDir, { recursive: true });
  const filePath = tokenFileForServer(tokensDir, serverId);
  const expiresAt = nowMs + Math.max(60, Number(payload.expiresIn || 3600)) * 1000;
  const record = {
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
    expiresAt,
    tokenType: payload.tokenType || 'Bearer',
    scope: payload.scope || payload.scopes.join(' '),
    metadata: {
      provider: serverId,
      clientId: payload.clientId,
      scopes: payload.scopes,
      refreshCount: 0,
      lastRefreshedAt: nowMs,
      lastUsedAt: nowMs,
      createdAt: nowMs,
    },
  };
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return filePath;
}

type RuntimeEntrySnapshot = {
  id: string;
  status?: string;
  toolCount?: number;
  toolNames?: string[];
  lastError?: string | null;
};

function readRuntimeStatusMap(runtimeStatePath: string): Map<string, RuntimeEntrySnapshot> {
  const map = new Map<string, RuntimeEntrySnapshot>();
  if (!fs.existsSync(runtimeStatePath)) return map;
  try {
    const parsed = JSON.parse(fs.readFileSync(runtimeStatePath, 'utf8')) as { entries?: unknown };
    if (!Array.isArray(parsed.entries)) return map;
    for (const entry of parsed.entries) {
      if (entry && typeof entry === 'object' && typeof (entry as { id?: unknown }).id === 'string') {
        const snap = entry as RuntimeEntrySnapshot;
        map.set(snap.id, snap);
      }
    }
  } catch (error) { logger.debug('Corrupted runtime state file does not block manifest listing.', error); }
  return map;
}

async function defaultProbeServer(entry: McpServerManifestEntry): Promise<McpProbeResult> {
  const startedAt = Date.now();
  const [{ McpClientManager }, { ToolRegistry }] = await Promise.all([
    import('../../ecosystem/mcp/McpClientManager.js'),
    import('../../ecosystem/tools/ToolRegistry.js'),
  ]);
  const transport = entry.transport || 'stdio';
  const manager = new McpClientManager({
    id: entry.id,
    transport,
    command: entry.command ?? null,
    args: entry.args ?? [],
    env: entry.env ?? {},
    allowedEnv: entry.allowedEnv ?? [],
    url: entry.url ?? null,
    headers: entry.headers ?? {},
    headerRefs: entry.headerRefs ?? {},
    oauth: entry.oauth,
    connectTimeoutMs: 10_000,
  });
  const registry = new ToolRegistry();
  try {
    await manager.connect(registry);
    const health = await manager.healthCheck();
    const tools: McpControlToolSummary[] = registry.getAllTools().map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: (tool.parameters as unknown as Record<string, unknown>) || {},
    }));
    return {
      ok: health.status === 'online',
      serverId: entry.id,
      status: health.status,
      latencyMs: health.latencyMs,
      toolCount: health.toolCount || tools.length,
      serverVersion: health.serverVersion,
      error: health.error,
      tools,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      serverId: entry.id,
      status: 'offline',
      latencyMs: Date.now() - startedAt,
      toolCount: 0,
      serverVersion: null,
      error: error instanceof Error ? error.message : String(error),
      tools: [],
    };
  } finally {
    await manager.disconnect().catch(() => {});
  }
}

export class GatewayMcpControlHandler {
  private readonly manifestPath: string;
  private readonly runtimeStatePath: string;
  private readonly tokensDir: string;
  private readonly management: McpManagementService;
  private readonly writer: McpManifestWriterService;
  private readonly costCap: McpCostCapService;
  private readonly estimates: McpCostEstimateRegistry;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly probeServer: (entry: McpServerManifestEntry) => Promise<McpProbeResult>;
  private readonly oauthTransactions = new Map<string, PendingMcpOAuthTransaction>();
  private readonly spendApprovals = new Map<string, SpendApprovalEntry>();
  private readonly sendEvent?: (type: string, payload: unknown) => void;

  constructor(deps: McpControlDeps = {}) {
    this.manifestPath = path.resolve(deps.manifestPath || config.mcpServersManifestPath);
    this.runtimeStatePath = path.resolve(deps.runtimeStatePath || config.mcpRuntimeStateFile);
    this.tokensDir = path.resolve(
      deps.tokensDir || path.join(config.zavorthHomeRoot, 'mcp-tokens'),
    );
    this.management = new McpManagementService({ manifestPath: this.manifestPath });
    this.writer = new McpManifestWriterService(this.manifestPath);
    this.costCap = deps.costCapService || new McpCostCapService();
    this.estimates = deps.costEstimateRegistry || new McpCostEstimateRegistry();
    this.fetchImpl = deps.fetchImpl || fetch;
    this.now = deps.now || (() => Date.now());
    this.probeServer = deps.probeServer || defaultProbeServer;
    this.sendEvent = deps.sendEvent;
  }

  public canHandle(method: string): boolean {
    return method.startsWith('mcp.');
  }

  public listServers(): McpControlServerSummary[] {
    const entries = this.management.list();
    const runtimeMap = readRuntimeStatusMap(this.runtimeStatePath);
    return entries.map((entry) => this.toServerSummary(entry, runtimeMap.get(entry.id)));
  }

  private toServerSummary(
    entry: McpServerManifestEntry,
    runtime?: RuntimeEntrySnapshot,
  ): McpControlServerSummary {
    const enabled = entry.enabled !== false;
    let status: McpControlServerSummary['status'] = 'disconnected';
    if (!enabled) {
      status = 'disconnected';
    } else if (runtime?.status === 'connected') {
      status = 'connected';
    } else if (runtime?.status === 'failed') {
      status = 'error';
    }
    const tools: McpControlToolSummary[] = Array.isArray(runtime?.toolNames)
      ? runtime.toolNames.map((toolName) => ({
          name: toolName,
          description: '',
          inputSchema: {},
          estimatedCostUsd: this.estimates.estimateUsdFor(entry.id, toolName),
          costUnit: 'call',
        }))
      : [];
    return {
      id: entry.id,
      name: entry.id,
      status,
      tools,
      transport: toWireTransport(entry.transport),
      rawTransport: entry.transport || 'stdio',
      command: entry.command ?? null,
      args: entry.args ?? [],
      url: entry.url ?? null,
      enabled,
      oauthConfigured: Boolean(entry.oauth?.tokenEndpoint && entry.oauth?.clientId),
      oauthAuthorized: hasStoredToken(this.tokensDir, entry.id),
      lastError: runtime?.lastError ?? null,
    };
  }

  public async handle(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    if (method === 'mcp.catalog' || method === 'mcp.servers.list') {
      return { ok: true, result: { servers: this.listServers() } };
    }

    if (method === 'mcp.servers.add' || method === 'mcp.servers.update') {
      const parsed = mcpAddOrUpdateSchema.safeParse(params);
      if (!parsed.success) {
        const detail = parsed.error.issues.map((i) => i.message).join('; ');
        return { ok: false, code: 'invalid_params', message: `Invalid MCP server payload: ${detail}` };
      }
      const id = normalizeServerId(parsed.data.id || parsed.data.name);
      if (!id) {
        return { ok: false, code: 'invalid_params', message: 'MCP server id or name is required.' };
      }
      const existing = method === 'mcp.servers.update' ? this.management.get(id) : null;
      if (method === 'mcp.servers.update' && !existing) {
        return { ok: false, code: 'not_found', message: `MCP server "${id}" was not found.` };
      }
      const nextTransport = parsed.data.transport
        ? toManifestTransport(parsed.data.transport)
        : (existing?.transport ?? 'stdio');
      const oauthSpec = parsed.data.oauth
        ? {
            tokenPath: parsed.data.oauth.tokenPath || tokenFileForServer(this.tokensDir, id),
            clientId: parsed.data.oauth.clientId,
            ...(parsed.data.oauth.clientSecret ? { clientSecret: parsed.data.oauth.clientSecret } : {}),
            tokenEndpoint: parsed.data.oauth.tokenEndpoint,
            ...(parsed.data.oauth.scopes ? { scopes: parsed.data.oauth.scopes } : {}),
            ...(parsed.data.oauth.authorizeUrl ? { authorizeUrl: parsed.data.oauth.authorizeUrl } : {}),
          }
        : existing?.oauth;

      const candidate: Record<string, unknown> = {
        ...(existing || {}),
        id,
        enabled: parsed.data.enabled ?? existing?.enabled ?? true,
        transport: nextTransport,
        ...(parsed.data.command !== undefined ? { command: parsed.data.command } : existing?.command ? { command: existing.command } : {}),
        ...(parsed.data.args !== undefined ? { args: parsed.data.args } : existing?.args ? { args: existing.args } : {}),
        ...(parsed.data.env !== undefined ? { env: parsed.data.env } : existing?.env ? { env: existing.env } : {}),
        ...(parsed.data.allowedEnv !== undefined ? { allowedEnv: parsed.data.allowedEnv } : {}),
        ...(parsed.data.url !== undefined ? { url: parsed.data.url } : existing?.url ? { url: existing.url } : {}),
        ...(parsed.data.headers !== undefined ? { headers: parsed.data.headers } : existing?.headers ? { headers: existing.headers } : {}),
        ...(parsed.data.headerRefs !== undefined ? { headerRefs: parsed.data.headerRefs } : {}),
        ...(parsed.data.capability !== undefined ? { capability: parsed.data.capability } : {}),
        ...(oauthSpec ? { oauth: oauthSpec } : {}),
      };

      const written = this.writer.writeEntry(candidate);
      if ('error' in written) {
        return { ok: false, code: 'invalid_params', message: written.error };
      }
      const saved = this.management.get(id);
      const summary = saved ? this.toServerSummary(saved) : null;
      this.sendEvent?.('mcp.changed', { action: written.mode, serverId: id });
      return { ok: true, result: summary };
    }

    if (method === 'mcp.servers.remove') {
      const serverId = normalizeServerId(String(params.serverId || params.id || params.name || ''));
      if (!serverId) {
        return { ok: false, code: 'invalid_params', message: 'mcp.servers.remove requires serverId.' };
      }
      const outcome = this.management.remove(serverId);
      if (!outcome.success) {
        return {
          ok: false,
          code: outcome.action === 'not_found' ? 'not_found' : 'request_failed',
          message: outcome.message,
        };
      }
      const tokenFile = tokenFileForServer(this.tokensDir, serverId);
      if (fs.existsSync(tokenFile)) {
        fs.rmSync(tokenFile, { force: true });
      }
      this.sendEvent?.('mcp.changed', { action: 'removed', serverId });
      return { ok: true, result: outcome };
    }

    if (method === 'mcp.servers.toggle') {
      const serverId = normalizeServerId(String(params.serverId || params.id || ''));
      if (!serverId || typeof params.enabled !== 'boolean') {
        return { ok: false, code: 'invalid_params', message: 'mcp.servers.toggle requires serverId and boolean enabled.' };
      }
      const outcome = this.management.setEnabled(serverId, params.enabled);
      if (!outcome.success) {
        return { ok: false, code: 'not_found', message: outcome.message };
      }
      this.sendEvent?.('mcp.changed', { action: 'toggled', serverId, enabled: params.enabled });
      return { ok: true, result: { ok: true, serverId, enabled: params.enabled, message: outcome.message } };
    }

    if (method === 'mcp.servers.test') {
      const serverId = normalizeServerId(String(params.serverId || params.id || ''));
      if (!serverId) {
        return { ok: false, code: 'invalid_params', message: 'mcp.servers.test requires serverId.' };
      }
      const entry = this.management.get(serverId);
      if (!entry) {
        return { ok: false, code: 'not_found', message: `MCP server "${serverId}" is not installed.` };
      }
      const result = await this.probeServer(entry);
      return { ok: true, result };
    }

    if (method === 'mcp.servers.oauth.start') {
      return this.handleOAuthStart(params);
    }

    if (method === 'mcp.servers.oauth.poll') {
      return this.handleOAuthPoll(params);
    }

    if (method === 'mcp.servers.oauth.callback') {
      return this.handleOAuthCallback(params);
    }

    if (method === 'mcp.servers.oauth.cancel') {
      return this.handleOAuthCancel(params);
    }

    if (method === 'mcp.cost.cap.get') {
      return { ok: true, result: this.costCap.describeLimits() };
    }

    if (method === 'mcp.cost.cap.set') {
      const maxToolCallsPerSession = typeof params.maxToolCallsPerSession === 'number'
        ? params.maxToolCallsPerSession
        : undefined;
      const rawEstimatedCostUsd = params.maxEstimatedCostUsdPerSession;
      const maxEstimatedCostUsdPerSession = typeof rawEstimatedCostUsd === 'number'
        ? rawEstimatedCostUsd
        : undefined;
      const currency = typeof params.currency === 'string' ? params.currency : undefined;
      const usdRate = typeof params.usdRate === 'number' ? params.usdRate : undefined;
      this.costCap.configure({
        ...(maxToolCallsPerSession !== undefined ? { maxToolCallsPerSession } : {}),
        ...(maxEstimatedCostUsdPerSession !== undefined ? { maxEstimatedCostUsdPerSession } : {}),
        ...(currency !== undefined ? { currency } : {}),
        ...(usdRate !== undefined ? { usdRate } : {}),
      });
      return { ok: true, result: this.costCap.describeLimits() };
    }

    if (method === 'mcp.cost.estimate') {
      const serverId = normalizeServerId(String(params.serverId || ''));
      const toolName = String(params.toolName || '').trim();
      if (!serverId || !toolName) {
        return { ok: false, code: 'invalid_params', message: 'mcp.cost.estimate requires serverId and toolName.' };
      }
      const limits = this.costCap.describeLimits();
      return {
        ok: true,
        result: {
          serverId,
          toolName,
          estimatedCostUsd: this.estimates.estimateUsdFor(serverId, toolName),
          costUnit: 'call',
          confidence: 'medium',
          currency: limits.currency,
          usdRate: limits.usdRate,
        },
      };
    }

    if (method === 'mcp.spend.approve') {
      const id = String(params.id || '').trim();
      const sessionId = String(params.sessionId || '').trim();
      const serverId = normalizeServerId(String(params.serverId || ''));
      const toolName = String(params.toolName || '').trim();
      if (!id || !sessionId || !serverId || !toolName) {
        return { ok: false, code: 'invalid_params', message: 'mcp.spend.approve requires id, sessionId, serverId, and toolName.' };
      }
      const estimatedCostUsd = typeof params.estimatedCostUsd === 'number' ? params.estimatedCostUsd : 0;
      const entry: SpendApprovalEntry = {
        id,
        sessionId,
        serverId,
        toolName,
        estimatedCostUsd,
        approved: params.approved !== false,
        scope: 'once',
        receiptId: `spend_${crypto.randomUUID()}`,
        decidedAt: this.now(),
      };
      this.spendApprovals.set(id, entry);
      return {
        ok: true,
        result: {
          approved: entry.approved,
          scope: entry.scope,
          actualCostUsd: entry.estimatedCostUsd,
          receiptId: entry.receiptId,
        },
      };
    }

    if (method === 'mcp.spend.status') {
      const requestId = String(params.requestId || '').trim();
      if (!requestId) {
        return { ok: false, code: 'invalid_params', message: 'mcp.spend.status requires requestId.' };
      }
      const entry = this.spendApprovals.get(requestId);
      if (!entry) {
        return { ok: true, result: null };
      }
      return {
        ok: true,
        result: {
          approved: entry.approved,
          scope: entry.scope,
          actualCostUsd: entry.estimatedCostUsd,
          receiptId: entry.receiptId,
        },
      };
    }

    return { ok: false, code: 'unknown_method', message: `Unsupported MCP method: ${method}` };
  }

  private handleOAuthStart(
    params: Record<string, unknown>,
  ): { ok: true; result: unknown } | { ok: false; code: string; message: string } {
    const parsed = oauthStartSchema.safeParse(params);
    if (!parsed.success) {
      return {
        ok: false,
        code: 'invalid_params',
        message: parsed.error.issues.map((i) => i.message).join('; '),
      };
    }
    const serverId = normalizeServerId(parsed.data.serverId);
    const entry = this.management.get(serverId);
    const storedOAuth = (entry?.oauth || {}) as {
      authorizeUrl?: string;
      tokenEndpoint?: string;
      clientId?: string;
      clientSecret?: string;
      scopes?: string[];
    };
    const authorizeBase = parsed.data.authorizeUrl || storedOAuth.authorizeUrl;
    const tokenEndpoint = parsed.data.tokenEndpoint || storedOAuth.tokenEndpoint;
    const clientId = parsed.data.clientId || storedOAuth.clientId;
    if (!authorizeBase || !tokenEndpoint || !clientId) {
      return {
        ok: false,
        code: 'mcp_oauth_not_configured',
        message: `MCP server "${serverId}" does not declare OAuth endpoints and clientId.`,
      };
    }

    const redirectUri = String(parsed.data.client_redirect_uri || parsed.data.redirectUri || '').trim();
    if (!redirectUri || !isLoopbackRedirectUri(redirectUri)) {
      return {
        ok: false,
        code: 'invalid_redirect_uri',
        message: 'MCP OAuth requires a loopback redirect URI (http://127.0.0.1 or http://localhost).',
      };
    }

    const codeVerifier = toBase64Url(crypto.randomBytes(32));
    const codeChallenge = toBase64Url(crypto.createHash('sha256').update(codeVerifier, 'ascii').digest());
    const state = toBase64Url(crypto.randomBytes(24));
    const scopes = parsed.data.scopes || storedOAuth.scopes || [];
    const authUrl = new URL(authorizeBase);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', state);
    if (scopes.length > 0) {
      authUrl.searchParams.set('scope', scopes.join(' '));
    }

    const nowMs = this.now();
    const sessionId = crypto.randomUUID();
    const tx: PendingMcpOAuthTransaction = {
      sessionId,
      serverId,
      state,
      codeVerifier,
      redirectUri,
      authorizeUrl: authUrl.toString(),
      tokenEndpoint,
      clientId,
      clientSecret: parsed.data.clientSecret || storedOAuth.clientSecret || '',
      scopes,
      status: 'pending',
      error: null,
      createdAt: nowMs,
      expiresAt: nowMs + DEFAULT_OAUTH_TTL_MS,
    };
    this.oauthTransactions.set(sessionId, tx);
    return {
      ok: true,
      result: {
        sessionId,
        serverId,
        authorizeUrl: tx.authorizeUrl,
        redirectUri: tx.redirectUri,
        state: tx.state,
        expiresAt: tx.expiresAt,
      },
    };
  }

  private handleOAuthPoll(
    params: Record<string, unknown>,
  ): { ok: true; result: unknown } | { ok: false; code: string; message: string } {
    const sessionId = String(params.sessionId || '').trim();
    const tx = this.oauthTransactions.get(sessionId);
    if (!tx) {
      return { ok: false, code: 'not_found', message: 'MCP OAuth session not found.' };
    }
    if (tx.status === 'pending' && this.now() > tx.expiresAt) {
      tx.status = 'expired';
      tx.error = 'OAuth authorization session expired.';
    }
    return {
      ok: true,
      result: {
        sessionId: tx.sessionId,
        serverId: tx.serverId,
        status: tx.status,
        error: tx.error,
        expiresAt: tx.expiresAt,
      },
    };
  }

  private async handleOAuthCallback(
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    const parsed = oauthCallbackSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'Invalid MCP OAuth callback payload.' };
    }
    const tx = this.oauthTransactions.get(parsed.data.sessionId);
    if (!tx) {
      return { ok: false, code: 'not_found', message: 'MCP OAuth session not found.' };
    }
    if (this.now() > tx.expiresAt) {
      tx.status = 'expired';
      tx.error = 'OAuth authorization session expired.';
      return { ok: false, code: 'oauth_expired', message: tx.error };
    }
    if (!parsed.data.state || !timingSafeMatch(parsed.data.state, tx.state)) {
      tx.status = 'failed';
      tx.error = 'OAuth state mismatch.';
      return { ok: false, code: 'oauth_state_mismatch', message: tx.error };
    }
    if (parsed.data.error) {
      tx.status = 'failed';
      tx.error = parsed.data.error;
      return { ok: false, code: 'oauth_denied', message: parsed.data.error };
    }
    const code = String(parsed.data.code || '').trim();
    if (!code) {
      return { ok: false, code: 'invalid_params', message: 'Authorization code is required.' };
    }

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: tx.redirectUri,
      client_id: tx.clientId,
      code_verifier: tx.codeVerifier,
    });
    if (tx.clientSecret) {
      body.set('client_secret', tx.clientSecret);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(tx.tokenEndpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
    } catch (error: unknown) {
      tx.status = 'failed';
      tx.error = error instanceof Error ? error.message : String(error);
      return { ok: false, code: 'oauth_exchange_failed', message: tx.error };
    }

    if (!response.ok) {
      tx.status = 'failed';
      tx.error = `Token exchange failed (HTTP ${response.status})`;
      return { ok: false, code: 'oauth_exchange_failed', message: tx.error };
    }

    const tokenJson = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      token_type?: string;
      scope?: string;
    };
    if (!tokenJson.access_token) {
      tx.status = 'failed';
      tx.error = 'Token response omitted access_token.';
      return { ok: false, code: 'oauth_exchange_failed', message: tx.error };
    }

    const tokenPath = writeStoredToken(
      this.tokensDir,
      tx.serverId,
      {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresIn: tokenJson.expires_in,
        tokenType: tokenJson.token_type,
        scope: tokenJson.scope,
        clientId: tx.clientId,
        scopes: tx.scopes,
      },
      this.now(),
    );
    tx.status = 'authorized';
    tx.error = null;
    this.sendEvent?.('mcp.changed', { action: 'oauth_authorized', serverId: tx.serverId });
    return {
      ok: true,
      result: {
        ok: true,
        sessionId: tx.sessionId,
        serverId: tx.serverId,
        status: tx.status,
        tokenPath,
      },
    };
  }

  private handleOAuthCancel(
    params: Record<string, unknown>,
  ): { ok: true; result: unknown } | { ok: false; code: string; message: string } {
    const sessionId = String(params.sessionId || '').trim();
    const tx = this.oauthTransactions.get(sessionId);
    if (!tx) {
      return { ok: false, code: 'not_found', message: 'MCP OAuth session not found.' };
    }
    tx.status = 'cancelled';
    return { ok: true, result: { ok: true, sessionId, serverId: tx.serverId, status: tx.status } };
  }
}
