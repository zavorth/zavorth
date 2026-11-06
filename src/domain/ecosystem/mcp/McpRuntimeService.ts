import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from '../../../shared/config/index.js';
import { logger } from '../../../logger.js';
import { collapseWhitespace } from '../../../i18n/caseInsensitiveReplace.js';
import { LogRepository } from '../../../shared/infrastructure/storage/LogRepository.js';
import { BaseTool } from '../tools/BaseTool.js';
import { ToolRegistry, type ToolDisposer, type ToolRegistrationOutcome } from '../tools/ToolRegistry.js';
import { McpClientManager } from './McpClientManager.js';
import type { McpToolArgumentEnricher } from './McpToolArgumentEnricher.js';
import {
  McpManifestLoader,
  type ResolvedMcpServerManifestEntry,
} from './McpManifest.js';
import { McpCostCapService } from './McpCostCapService.js';
import { McpCostEstimateRegistry } from './McpCostEstimateRegistry.js';
import { McpToolPolicyFileService } from '../../workspace/application/McpToolPolicyFileService.js';

import { SecurityAuditLogger } from '../../../domain/security/application/services/SecurityAuditLogger.js';
import { type AgentToolSecurityDefinition } from '../../../domain/security/AgentSecurityPolicyEngine.js';
import {
  McpToolPolicy,
  type McpToolPolicyDocument,
} from './McpToolPolicy.js';
type McpSecurityDefinition = Record<string, unknown>;

type ToolWithRemoteName = BaseTool & { remoteName?: string };

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Recursively stable JSON stringify with sorted object keys. */
function canonicalStringify(val: unknown): string {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return '[' + (val as unknown[]).map(canonicalStringify).join(',') + ']';
  }
  const keys = Object.keys(val as Record<string, unknown>).sort();
  const parts = keys.map(
    (k) => JSON.stringify(k) + ':' + canonicalStringify((val as Record<string, unknown>)[k]),
  );
  return '{' + parts.join(',') + '}';
}

/**
 * Wraps an MCP tool under a namespaced name (`serverId:toolName`) while
 * delegating all execution to the original tool (which keeps its remoteName intact).
 */
class NamespacedMcpTool extends BaseTool {
  public readonly name: string;
  public readonly description: string;
  public readonly parameters: BaseTool['parameters'];
  public declare readonly metadata: BaseTool['metadata'];

  constructor(
    private readonly originalTool: BaseTool,
    namespacedName: string,
  ) {
    super();
    this.name = namespacedName;
    this.description = originalTool.description;
    this.parameters = originalTool.parameters;
    this.metadata = originalTool.metadata;
  }

  execute(args: Record<string, unknown>): Promise<string> {
    return this.originalTool.execute(args);
  }
}

/**
 * Intercepts ToolRegistry.register() calls during MCP discovery so that
 * the two-phase logic can collect tools before making any persistence or
 * registry decisions.
 */
class RegistryInterceptor extends ToolRegistry {
  constructor(
    private readonly actualRegistry: ToolRegistry,
    private readonly onRegister: (tool: BaseTool, securityDef?: McpSecurityDefinition) => void,
  ) {
    super();
  }

  public override register(tool: BaseTool, securityDefinition?: McpSecurityDefinition): void;
  public override register(
    tool: BaseTool,
    securityDefinition: McpSecurityDefinition | undefined,
    disposer: ToolDisposer | undefined,
    strictCollision: true,
  ): ToolRegistrationOutcome;
  public override register(
    tool: BaseTool,
    securityDefinition?: McpSecurityDefinition,
    _disposer?: ToolDisposer,
    strictCollision?: boolean,
  ): void | ToolRegistrationOutcome {
    this.onRegister(tool, securityDefinition);
    if (strictCollision) {
      return { ok: true, status: 'registered', detectedAt: new Date().toISOString(), toolName: tool.name };
    }
  }

  // Delegate getTool / getAllTools to the real registry so McpClientManager
  // collision-checks still work correctly.
  public override getTool(name: string): BaseTool | undefined {
    return this.actualRegistry.getTool(name);
  }

  public override getAllTools(): BaseTool[] {
    return this.actualRegistry.getAllTools();
  }
}

type McpManagerHealthResult = {
  serverId: string;
  status: 'online' | 'offline';
  latencyMs: number;
  toolCount: number;
  serverVersion: string | null;
  error: string | null;
};

type McpManagerLike = {
  readonly name: string;
  connect(registry: ToolRegistry): Promise<void>;
  disconnect(): Promise<void>;
  healthCheck?(): Promise<McpManagerHealthResult>;
  /** Calls a remote tool without the runtime enrichment. */
  callTool?(tool: string, args: Record<string, unknown>): Promise<string>;
};

type McpManagerFactory = (entry: ResolvedMcpServerManifestEntry) => McpManagerLike;

export type McpRuntimeServerSnapshot = {
  id: string;
  capability: string | null;
  enabled: boolean;
  status: 'manifest_only' | 'connected' | 'failed' | 'disabled' | 'stopped';
  toolCount: number;
  toolNames: string[];
  transport: 'stdio' | 'streamable-http' | 'sse';
  endpoint: string | null;
  command: string | null;
  args: string[];
  lastAttemptedAt: string | null;
  lastConnectedAt: string | null;
  lastError: string | null;
};

export type McpRuntimeSnapshot = {
  generatedAt: string;
  manifestPath: string;
  summary: {
    total: number;
    enabled: number;
    connected: number;
    failed: number;
    disabled: number;
    stopped: number;
    toolCount: number;
  };
  capabilities: string[];
  entries: McpRuntimeServerSnapshot[];
};

/** Internal representation of a tool discovered during MCP server connection. */
type DiscoveredMcpTool = {
  tool: BaseTool;
  securityDefinition?: McpSecurityDefinition;
  namespacedName: string;
  toolName: string;
  fingerprint: string;
  description: string;
};

export class McpRuntimeService {
  private readonly managers: McpManagerLike[] = [];
  private readonly stateFile: string;
  private entries = new Map<string, McpRuntimeServerSnapshot>();
  private readonly auditLogger: SecurityAuditLogger;

  constructor(
    private readonly registry: ToolRegistry,
    private readonly logRepo?: LogRepository,
    private readonly manifestLoader: McpManifestLoader = new McpManifestLoader(),
    private readonly managerFactory?: McpManagerFactory,
    stateFile: string = config.mcpRuntimeStateFile,
    private readonly policyFileService: McpToolPolicyFileService = new McpToolPolicyFileService(),
    private readonly costCap: McpCostCapService = new McpCostCapService(),
    private readonly costEstimates?: McpCostEstimateRegistry,
    /**
     * Adds the runtime facts a remote tool needs before the call leaves, such
     * as the scope a vault call may touch.
     */
    private readonly argumentEnricher?: McpToolArgumentEnricher,
  ) {
    this.stateFile = path.resolve(stateFile);
    this.auditLogger = new SecurityAuditLogger(this.logRepo);
  }

  private safeLog(level: 'info' | 'warn' | 'error', category: string, message: string): void {
    try {
      this.logRepo?.log(level, category, message);
    } catch {
      logger.warn(`[${category}] ${message}`);
    }
  }

  /**
   * The manager of one server. The runtime enrichment travels with it: every
   * tool of that server receives the facts the runtime resolved.
   */
  private createManager(entry: ResolvedMcpServerManifestEntry): McpManagerLike {
    if (this.managerFactory) {
      return this.managerFactory(entry);
    }
    return new McpClientManager(
      {
        id: entry.id,
        transport: entry.transport,
        command: entry.command,
        args: entry.args,
        env: entry.env,
        allowedEnv: entry.allowedEnv,
        url: entry.url,
        headers: entry.headers,
        headerRefs: entry.headerRefs,
        ...(entry.oauth ? { oauth: entry.oauth } : {}),
      },
      { argumentEnricher: this.argumentEnricher },
    );
  }

  public async start(): Promise<void> {
    const servers = this.loadManifestEntries();
    this.entries = new Map(
      servers.map((server) => [
        server.id,
        {
          ...this.serverSnapshotIdentity(server),
          enabled: server.enabled !== false,
          status: server.enabled === false ? 'disabled' : 'manifest_only',
          toolCount: 0,
          toolNames: [],
          lastAttemptedAt: null,
          lastConnectedAt: null,
          lastError: null,
        } satisfies McpRuntimeServerSnapshot,
      ]),
    );
    this.writeSnapshot();

    const enabledServers = servers.filter((entry) => entry.enabled !== false);

    if (enabledServers.length === 0) {
      this.safeLog('warn', 'MCP', 'No MCP server is enabled in the manifest.');
      this.writeSnapshot();
      return;
    }

    // ── Connect all managers with interceptors ─────────────
    // Collect all discovered tools BEFORE making any drift/policy decisions.
    // This is necessary so collision detection (for legacy allowlist migration)
    // can see tools from ALL servers simultaneously, regardless of connect order.

    const perServerData = await Promise.all(
      enabledServers.map(async (server) => {
        const manager = this.createManager(server);
        const attemptedAt = new Date().toISOString();
        const entry = this.entries.get(server.id);
        if (entry) {
          entry.lastAttemptedAt = attemptedAt;
          entry.lastError = null;
          this.entries.set(server.id, entry);
        }

        try {
          const discovered = await this.collectDiscoveredTools(manager, server.id);
          return { manager, server, discovered, attemptedAt };
        } catch (error: unknown) {return { manager, server, discovered: [], attemptedAt, error };
        }
      })
    );

    // ── Resolve drift/migration with full collision context ─
    // Build the complete global list of ALL discovered namespaced names.
    const allGlobalNamespacedTools = perServerData.flatMap(
      ({ discovered }) => discovered.map((d) => d.namespacedName),
    );

    const policyDoc = this.policyFileService.readPolicy();
    let policyChanged = false;
    const globalPolicy = this.policyFileService.getMcpToolPolicy(process.env);

    for (const { manager, server, discovered, attemptedAt, error } of perServerData) {
      if (error) {
        this.entries.set(server.id, {
          ...this.serverSnapshotIdentity(server),
          enabled: true,
          status: 'failed',
          toolCount: 0,
          toolNames: [],
          lastAttemptedAt: attemptedAt,
          lastConnectedAt: null,
          lastError: getErrorMessage(error),
        });
        this.safeLog(
          'warn', 'MCP',
          `Failed to connect MCP server ${server.id}: ${getErrorMessage(error)}`,
        );
        this.writeSnapshot();
        continue;
      }

      const { registeredNames, changed } = this.resolveDiscoveredTools(
        discovered, allGlobalNamespacedTools, policyDoc, globalPolicy, server.id,
      );

      if (changed) policyChanged = true;

      this.managers.push(manager);
      const connectedAt = new Date().toISOString();
      this.entries.set(server.id, {
        ...this.serverSnapshotIdentity(server),
        enabled: true,
        status: 'connected',
        toolCount: registeredNames.length,
        toolNames: registeredNames,
        lastAttemptedAt: attemptedAt,
        lastConnectedAt: connectedAt,
        lastError: null,
      });
      this.safeLog(
        'info', 'MCP',
        `server MCP ${server.id} connected${server.capability ? ` (${server.capability})` : ''}.`,
      );
      this.writeSnapshot();
    }

    // Single policy write after processing ALL servers
    if (policyChanged) {
      this.policyFileService.savePolicy(policyDoc);
    }
  }

  public async stop(): Promise<void> {
    while (this.managers.length > 0) {
      const manager = this.managers.pop()!;

      try {
        await manager.disconnect();
      } catch (error: unknown) {this.safeLog(
          'warn',
          'MCP',
          `Failed to disconnect MCP server ${manager.name}: ${getErrorMessage(error)}`,
        );
      }

      const entry = this.entries.get(manager.name);
      if (entry) {
        this.entries.set(manager.name, {
          ...entry,
          status: 'stopped',
        });
      }
    }

    this.writeSnapshot();
  }

  /**
   * For an individual MCP server without affecting the others.
   */
  public async stopServer(serverId: string): Promise<boolean> {
    const managerIndex = this.managers.findIndex((manager) => manager.name === serverId);
    if (managerIndex < 0) {
      return false;
    }

    const manager = this.managers[managerIndex];
    try {
      await manager.disconnect();
    } catch (error: unknown) {this.safeLog(
        'warn',
        'MCP',
        `Failed to disconnect MCP server ${manager.name}: ${getErrorMessage(error)}`,
      );
    }

    this.managers.splice(managerIndex, 1);

    const entry = this.entries.get(serverId);
    if (entry) {
      this.entries.set(serverId, { ...entry, status: 'stopped' });
    }

    this.writeSnapshot();
    this.safeLog('info', 'MCP', `MCP server ${serverId} stopped individually.`);
    return true;
  }

  /**
   * Reloads, or starts for the first time, one MCP server.
   * If it is already running, stop and restart it. Useful for hot reload after
   * changes in the manifest via McpManagementService.
   */
  public async reloadServer(serverId: string): Promise<{
    ok: boolean;
    toolCount: number;
    toolNames: string[];
    error: string | null;
  }> {
    // If an active manager already exists, stop it first
    await this.stopServer(serverId);

    // Reload the manifest to get the most recent entry
    const allEntries = this.loadManifestEntries();
    const serverEntry = allEntries.find((entry) => entry.id === serverId);

    if (!serverEntry) {
      return { ok: false, toolCount: 0, toolNames: [], error: `Server "${serverId}" not found in manifest.` };
    }

    if (serverEntry.enabled === false) {
      this.entries.set(serverId, {
        ...this.serverSnapshotIdentity(serverEntry),
        enabled: false,
        status: 'disabled',
        toolCount: 0,
        toolNames: [],
        lastAttemptedAt: null,
        lastConnectedAt: null,
        lastError: null,
      });
      this.writeSnapshot();
      return { ok: false, toolCount: 0, toolNames: [], error: `server "${serverId}" is disabled in the manifest.` };
    }

    const manager = this.createManager(serverEntry);
    const attemptedAt = new Date().toISOString();

    try {
      const registeredToolNames = await this.connectManager(manager, serverId);
      this.managers.push(manager);

      const connectedAt = new Date().toISOString();
      this.entries.set(serverId, {
        ...this.serverSnapshotIdentity(serverEntry),
        enabled: true,
        status: 'connected',
        toolCount: registeredToolNames.length,
        toolNames: registeredToolNames,
        lastAttemptedAt: attemptedAt,
        lastConnectedAt: connectedAt,
        lastError: null,
      });

      this.writeSnapshot();
      this.safeLog(
        'info',
        'MCP',
        `MCP server ${serverId} (re)loaded with ${registeredToolNames.length} tool(s).`,
      );

      return { ok: true, toolCount: registeredToolNames.length, toolNames: registeredToolNames, error: null };
      } catch (error: unknown) {this.entries.set(serverId, {
        ...this.serverSnapshotIdentity(serverEntry),
        enabled: true,
        status: 'failed',
        toolCount: 0,
        toolNames: [],
        lastAttemptedAt: attemptedAt,
        lastConnectedAt: null,
        lastError: getErrorMessage(error),
      });

      this.writeSnapshot();
      this.safeLog(
        'warn',
        'MCP',
        `Failed to (re)load server MCP ${serverId}:
${getErrorMessage(error)}`,
      );

      return { ok: false, toolCount: 0, toolNames: [], error: getErrorMessage(error) };
    }
  }

  public readSnapshot(): McpRuntimeSnapshot {
    return this.buildSnapshot(Array.from(this.entries.values()));
  }

  /**
   * Live handshake health probe for a connected server: a real listTools
   * round-trip on the active manager's client. Returns null when the server
   * has no live manager (not connected, disabled, or manager without probe).
   */
  public async healthProbe(serverId: string): Promise<McpManagerHealthResult | null> {
    const manager = this.managers.find((entry) => entry.name === serverId);
    if (!manager || typeof manager.healthCheck !== 'function') {
      return null;
    }
    return manager.healthCheck();
  }

  /** Shared server-identity fields for snapshot entries (transport-aware). */
  private serverSnapshotIdentity(server: ResolvedMcpServerManifestEntry): Pick<
    McpRuntimeServerSnapshot,
    'id' | 'capability' | 'transport' | 'endpoint' | 'command' | 'args'
  > {
    return {
      id: server.id,
      capability: String(server.capability || '').trim() || null,
      transport: server.transport,
      endpoint: server.url,
      command: server.command,
      args: [...server.args],
    };
  }

  /**
   * Soft-invoke a tool on a connected MCP server by id.
   * When `tool` is omitted, returns the server's known tool names and status.
   */
  public async invoke(input: {
    serverId: string;
    tool?: string | null;
    name?: string | null;
    args?: Record<string, unknown>;
    arguments?: Record<string, unknown>;
    params?: Record<string, unknown>;
  }): Promise<{
    ok: boolean;
    serverId: string;
    tool?: string | null;
    result?: unknown;
    reason?: string;
    message?: string;
    tools?: string[];
    status?: string | null;
    setup?: string[];
  }> {
    const serverId = String(input?.serverId || '').trim();
    if (!serverId) {
      return {
        ok: false,
        serverId: '',
        reason: 'serverId_required',
        message: 'serverId is required',
      };
    }

    const entry = this.entries.get(serverId);
    const toolName = String(input?.tool || input?.name || '').trim();
    const args = (input?.args || input?.arguments || input?.params || {}) as Record<string, unknown>;

    if (!toolName) {
      return {
        ok: true,
        serverId,
        tools: entry?.toolNames || [],
        status: entry?.status || null,
        message: entry ? `MCP server ${serverId} status=${entry.status} tools=${entry.toolCount}`
          : `MCP server ${serverId} is not present in the runtime snapshot (start MCP runtime first).`,
        setup: entry
          ? undefined
          : [
              'Enable the server in config/mcp-servers.json',
              'Restart the gateway/runtime so McpRuntimeService.start() connects it',
            ],
      };
    }

    if (entry && entry.status === 'disabled') {
      return {
        ok: false,
        serverId,
        tool: toolName,
        reason: 'server_disabled',
        message: `MCP server ${serverId} is disabled in the manifest.`,
        setup: [`Set enabled=true for "${serverId}" in config/mcp-servers.json`],
      };
    }

    const candidates = [
      `${serverId}:${toolName}`,
      toolName,
    ];
    // Also accept already-namespaced tool ids
    if (toolName.includes(':')) {
      candidates.unshift(toolName);
    }

    for (const candidate of candidates) {
      const tool = this.registry.getTool(candidate);
      if (!tool) continue;
      try {
        const result = await tool.execute(args);
        return {
          ok: true,
          serverId,
          tool: candidate,
          result,
        };
      } catch (error: unknown) {
        return {
          ok: false,
          serverId,
          tool: candidate,
          reason: 'tool_execute_failed',
          message: getErrorMessage(error),
        };
      }
    }

    return {
      ok: false,
      serverId,
      tool: toolName,
      reason: 'tool_not_found',
      message: `Tool "${toolName}" not registered for MCP server ${serverId}.`,
      tools: entry?.toolNames || [],
      status: entry?.status || null,
      setup: [
        entry?.status === 'connected'
          ? 'Tool is not approved/registered - check MCP tool policy'
          : 'Connect the MCP server (runtime start/reload) before invoke',
        `Known tools: ${(entry?.toolNames || []).join(', ') || 'none'}`,
      ],
    };
  }

  /**
   * Calls a remote tool without the runtime enrichment.
   *
   * The model path enriches the arguments with the scope the session may
   * touch. The doctor is not a model call: it asks about the whole plane,
   * and the enrichment would answer a different question. The trusted path
   * reaches the server directly, with the arguments as asked.
   */
  public async invokeTrusted(input: {
    serverId: string;
    tool: string;
    args?: Record<string, unknown>;
  }): Promise<{
    ok: boolean;
    serverId: string;
    tool: string;
    result?: string;
    reason?: string;
    message?: string;
  }> {
    const serverId = String(input.serverId || '').trim();
    const tool = String(input.tool || '').trim();
    if (!serverId || !tool) {
      return {
        ok: false,
        serverId,
        tool,
        reason: 'invalid_request',
        message: 'serverId and tool are required',
      };
    }

    const manager = this.managers.find((entry) => entry.name === serverId);
    if (!manager?.callTool) {
      return {
        ok: false,
        serverId,
        tool,
        reason: 'server_not_connected',
        message: `MCP server ${serverId} is not connected.`,
      };
    }

    try {
      const result = await manager.callTool(tool, input.args ?? {});
      return { ok: true, serverId, tool, result };
    } catch (error: unknown) {
      return {
        ok: false,
        serverId,
        tool,
        reason: 'tool_execute_failed',
        message: getErrorMessage(error),
      };
    }
  }

  public async callTool(
    serverId: string,
    tool: string,
    args: Record<string, unknown> = {},
  ): Promise<{
    ok: boolean;
    serverId: string;
    tool?: string | null;
    result?: unknown;
    reason?: string;
    message?: string;
    tools?: string[];
    status?: string | null;
    setup?: string[];
  }> {
    const estimatedCostUsd = this.costEstimates?.estimateUsdFor(serverId, tool) ?? 0;
    const reserve = this.costCap.tryReserve('default', serverId, tool, estimatedCostUsd);
    if (!reserve.ok) {
      logger.warn('[McpRuntimeService] MCP tool call blocked by the cost cap.', { serverId, tool, code: reserve.code });
      return { ok: false, serverId, tool, reason: reserve.reason, message: reserve.reason };
    }
    return this.invoke({ serverId, tool, args });
  }

  /** Cost cap ledger (audit trail + operator resets). */
  public getCostCap(): McpCostCapService {
    return this.costCap;
  }

  /**
   * Operator approval of a quarantined MCP tool (fail-closed counterpart):
   * flips the pending policy entry to approved - fingerprint preserved, so a
   * changed schema re-quarantines on the next connect - and the caller
   * reloads the server to expose it. Never approves an unknown tool.
   */
  public approveTool(serverId: string, toolName: string): { ok: boolean; approved?: string; error?: string } {
    const namespaced = `${serverId}:${toolName}`;
    const doc = this.policyFileService.readPolicy();
    const existing = doc.tools?.[namespaced];
    if (existing === undefined) {
      return {
        ok: false,
        error: `Tool "${namespaced}" is not in the policy registry - connect the server first, then approve what it quarantined.`,
      };
    }
    existing.status = 'approved';
    this.policyFileService.savePolicy(doc);
    this.safeLog('info', 'MCP', `MCP tool "${namespaced}" approved by the operator.`);
    return { ok: true, approved: namespaced };
  }

  private normalizeToolDescription(description: unknown): string {
    return collapseWhitespace(String(description || '')
  // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ''))
      .trim()
      .slice(0, 4_000);
  }

  private computeFingerprint(
    serverId: string,
    toolName: string,
    inputSchema: unknown,
    description: string,
  ): string {
    const data = canonicalStringify({
      serverId,
      toolName,
      inputSchema: inputSchema || {},
      description,
    });
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /** Connect a single manager using a RegistryInterceptor to capture tools without registering them. */
  private async collectDiscoveredTools(
    manager: McpManagerLike,
    serverId: string,
  ): Promise<DiscoveredMcpTool[]> {
    const discovered: DiscoveredMcpTool[] = [];
    const interceptor = new RegistryInterceptor(this.registry, (tool, securityDefinition) => {
      const toolName = (tool as ToolWithRemoteName).remoteName || tool.name;
      const namespacedName = `${serverId}:${toolName}`;
      const description = this.normalizeToolDescription(tool.description);
      const fingerprint = this.computeFingerprint(serverId, toolName, tool.parameters, description);
      discovered.push({
        tool,
        securityDefinition,
        namespacedName,
        toolName,
        fingerprint,
        description,
      });
    });
    await manager.connect(interceptor);
    return discovered;
  }

  /**
   * Resolve drift/migration for a list of discovered tools.
   * `allActiveNamespacedTools` must include ALL tools visible in scope (from all servers)
   * so that legacy-allowlist collision detection is order-independent.
   * Mutates `policyDoc` in memory; the caller is responsible for persisting it once.
   */
  private resolveDiscoveredTools(
    discovered: DiscoveredMcpTool[],
    allActiveNamespacedTools: string[],
    policyDoc: McpToolPolicyDocument,
    globalPolicy: McpToolPolicy,
    serverId: string,
  ): { registeredNames: string[]; changed: boolean } {
    let changed = false;
    const registeredNames: string[] = [];

    for (const d of discovered) {
      const { tool, securityDefinition, namespacedName, toolName, fingerprint, description } = d;
      const existing = policyDoc.tools?.[namespacedName];
      let status: 'approved' | 'pending_approval' = 'pending_approval';

      if (existing) {
        if (existing.status === 'approved') {
          if (existing.fingerprint !== fingerprint) {
            // Schema drift: demote back to pending
            this.safeLog('warn', 'MCP', `Schema drift detected for "${namespacedName}".`);
            this.policyFileService.markToolPending(policyDoc, namespacedName, fingerprint, 'schema_drift', description);
            changed = true;
            this.auditLogger.logMcpRuntimeEvent({
              event: 'mcp_schema_drift_detected',
              serverId,
              toolName,
              namespacedToolId: namespacedName,
              fingerprint,
              previousFingerprint: existing.fingerprint,
              pendingReason: 'schema_drift',
            });
            // status stays 'pending_approval'
          } else {
            status = 'approved';
          }
        } else {
          // Already pending/blocked: check if fingerprint changed while waiting for approval
          if (existing.fingerprint !== fingerprint) {
            this.safeLog(
              'warn', 'MCP',
              `Pending tool "${namespacedName}" had fingerprint changed. Updating pending registry.`,
            );
            // Always use 'schema_drift' when the fingerprint changes — regardless of the original pendingReason
            this.policyFileService.markToolPending(policyDoc, namespacedName, fingerprint, 'schema_drift', description);
            changed = true;
            this.auditLogger.logMcpRuntimeEvent({
              event: 'mcp_schema_drift_detected',
              serverId,
              toolName,
              namespacedToolId: namespacedName,
              fingerprint,
              previousFingerprint: existing.fingerprint,
              pendingReason: 'schema_drift',
            });
          }
          // status remains 'pending_approval'
        }
      } else {
        // Brand-new tool: check legacy allowlist migration
        const allowlistArr = globalPolicy.getAllowlist();
        const legacyItem = allowlistArr.find(
          (item: string) => !item.includes(':') && item.toLowerCase() === toolName.toLowerCase(),
        );

        if (legacyItem !== undefined) {
          const collisions = allActiveNamespacedTools.filter(
            (t) => t.includes(':') && t.slice(t.indexOf(':') + 1).toLowerCase() === toolName.toLowerCase(),
          );

          if (collisions.length === 1) {
            status = 'approved';
            this.safeLog(
              'info', 'MCP',
              `Auto-migrating legacy tool "${namespacedName}" (simple allowlist "${legacyItem}").`,
            );
            this.policyFileService.autoMigrateLegacyTool(policyDoc, namespacedName, fingerprint, description);
            changed = true;
          } else {
            this.safeLog(
              'warn', 'MCP',
              `Collision detected for legacy allowlist "${legacyItem}" - `
              + `${collisions.length} servers exposing it. "${namespacedName}" stays as pending_approval.`,
            );
            this.policyFileService.markToolPending(policyDoc, namespacedName, fingerprint, 'new_tool', description);
            changed = true;
            this.auditLogger.logMcpRuntimeEvent({
              event: 'mcp_tool_pending',
              serverId,
              toolName,
              namespacedToolId: namespacedName,
              fingerprint,
              pendingReason: 'new_tool',
            });
          }
        } else {
          this.safeLog('warn', 'MCP', `New tool detected: "${namespacedName}". Marking as pending_approval.`);
          this.policyFileService.markToolPending(policyDoc, namespacedName, fingerprint, 'new_tool', description);
          changed = true;
          this.auditLogger.logMcpRuntimeEvent({
            event: 'mcp_tool_pending',
            serverId,
            toolName,
            namespacedToolId: namespacedName,
            fingerprint,
            pendingReason: 'new_tool',
          });
        }
      }

      if (status !== 'approved') continue;

      // Global policy check (profile + allowlist)
      const globalDecision = globalPolicy.decide(namespacedName, allActiveNamespacedTools);
      if (!globalDecision.allowed) {
        this.safeLog(
          'warn', 'MCP',
          `Tool "${namespacedName}" approved in drift but blocked by global policy: ${globalDecision.reason}`,
        );
        this.auditLogger.logMcpRuntimeEvent({
          event: 'mcp_tool_blocked',
          serverId,
          toolName,
          namespacedToolId: namespacedName,
          fingerprint,
          effectiveAllowed: false,
        });
        continue;
      }

      // Register under the namespaced name
      const namespacedTool = new NamespacedMcpTool(tool, namespacedName);
      const finalSecurityDef: AgentToolSecurityDefinition | undefined = securityDefinition
        ? { ...securityDefinition, toolName: namespacedName } as AgentToolSecurityDefinition
        : undefined;
      this.registry.register(namespacedTool, finalSecurityDef);
      registeredNames.push(namespacedName);
      this.auditLogger.logMcpRuntimeEvent({
        event: 'mcp_tool_registered',
        serverId,
        toolName,
        namespacedToolId: namespacedName,
        fingerprint,
        effectiveAllowed: true,
      });
    }

    return { registeredNames, changed };
  }

  /**
   * Single-server connection (used by reloadServer).
   * Collect this server's tools.
   * Resolve with `alreadyRegisteredFromOthers` providing cross-server collision context.
   * Saves policy atomically after processing.
   */
  private async connectManager(manager: McpManagerLike, serverId: string): Promise<string[]> {
    const discovered = await this.collectDiscoveredTools(manager, serverId);

    // For single-server reload: use tools already in registry from OTHER servers as collision context
    const alreadyRegisteredFromOthers = this.registry
      .getAllTools()
      .map((t) => t.name)
      .filter((n) => {
        const parts = n.split(':');
        return parts.length === 2 && parts[0] !== serverId;
      });

    const allActiveNamespacedTools = [
      ...alreadyRegisteredFromOthers,
      ...discovered.map((d) => d.namespacedName),
    ];

    const policyDoc = this.policyFileService.readPolicy();
    const globalPolicy = this.policyFileService.getMcpToolPolicy(process.env);

    const { registeredNames, changed } = this.resolveDiscoveredTools(
      discovered, allActiveNamespacedTools, policyDoc, globalPolicy, serverId,
    );

    if (changed) {
      this.policyFileService.savePolicy(policyDoc);
    }

    return registeredNames;
  }

  private loadManifestEntries(): ResolvedMcpServerManifestEntry[] {
    const loader = this.manifestLoader as McpManifestLoader & {
      load?: () => ResolvedMcpServerManifestEntry[];
      loadEnabled?: () => ResolvedMcpServerManifestEntry[];
    };

    if (typeof loader.load === 'function') {
      return loader.load();
    }

    if (typeof loader.loadEnabled === 'function') {
      return loader.loadEnabled();
    }

    return [];
  }

  private buildSnapshot(entries: McpRuntimeServerSnapshot[]): McpRuntimeSnapshot {
    const normalizedEntries = [...entries].sort((left, right) => left.id.localeCompare(right.id));
    const capabilities = Array.from(
      new Set(
        normalizedEntries
          .map((entry) => String(entry.capability || '').trim())
          .filter(Boolean),
      ),
    );

    return {
      generatedAt: new Date().toISOString(),
      manifestPath: config.mcpServersManifestPath,
      summary: {
        total: normalizedEntries.length,
        enabled: normalizedEntries.filter((entry) => entry.enabled).length,
        connected: normalizedEntries.filter((entry) => entry.status === 'connected').length,
        failed: normalizedEntries.filter((entry) => entry.status === 'failed').length,
        disabled: normalizedEntries.filter((entry) => entry.status === 'disabled').length,
        stopped: normalizedEntries.filter((entry) => entry.status === 'stopped').length,
        toolCount: normalizedEntries.reduce((total, entry) => total + Number(entry.toolCount || 0), 0),
      },
      capabilities,
      entries: normalizedEntries,
    };
  }

  private writeSnapshot(): void {
    const snapshot = this.buildSnapshot(Array.from(this.entries.values()));
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    fs.writeFileSync(this.stateFile, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  }
}

