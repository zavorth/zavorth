/**
 * Zavorth MCP Marketplace Tool.
 * Lists REAL MCP servers only: manifest-configured entries, locally installed
 * records, and optional operator-curated catalog entries. Fabricated
 * downloads/ratings are forbidden; provenance is always labeled.
 */

import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { logger } from '../../../logger.js';
import { CREDENTIAL_HONESTY_INSTRUCTION } from '../../security/honesty/CredentialHonestyInstruction.js';
import { McpManifestLoader } from '../mcp/McpManifest.js';
import { McpManifestWriterService } from '../mcp/McpManifestWriterService.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { EnvFileService } from '../../workspace/application/EnvFileService.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import { CompanionServiceTokens } from '../../../bootstrap/companionComposition.js';

/** Structural control surface - satisfied by McpRuntimeService. */
type McpRuntimeControl = {
  reloadServer(serverId: string): Promise<{ ok: boolean; toolCount: number; toolNames: string[]; error: string | null }>;
  healthProbe(serverId: string): Promise<unknown>;
  getCostCap?(): {
    configure(limits: {
      maxToolCallsPerSession?: number;
      maxEstimatedCostUsdPerSession?: number | null;
      currency?: string;
      usdRate?: number;
    }): void;
    describeLimits(): { maxToolCallsPerSession: number; maxEstimatedCostUsdPerSession: number | null; currency: string; usdRate: number };
    formatAmount(usd: number): string;
    readSnapshot(): { sessions: ReadonlyArray<{ sessionId: string; toolCalls: number; estimatedCostUsd: number }> };
  };
  approveTool?(serverId: string, toolName: string): { ok: boolean; approved?: string; error?: string };
};

const OPERATOR_CATALOG_ENTRY_SCHEMA = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
    category: z.string().min(1).optional(),
    capabilities: z.array(z.string().min(1)).optional(),
    tags: z.array(z.string().min(1)).optional(),
    install_command: z.string().min(1).optional(),
    config_template: z.record(z.string(), z.unknown()).optional(),
    downloads: z.number().int().nonnegative().optional(),
    rating: z.number().min(0).max(5).optional(),
    verified: z.boolean().optional(),
  })
  .strict();

export type McpOperatorCatalogEntry = z.infer<typeof OPERATOR_CATALOG_ENTRY_SCHEMA>;

export interface McpServerEntry {
  id: string;
  source: 'configured' | 'installed' | 'operator-catalog';
  name: string;
  description: string;
  transport: 'stdio' | 'streamable-http' | 'sse';
  endpoint: string | null;
  category: string;
  capabilities: string[];
  install_command: string | null;
  config_template: Record<string, unknown>;
  tags: string[];
  downloads?: number;
  rating?: number;
  verified?: boolean;
}

export class ZavorthMcpMarketplaceTool extends BaseTool {
  public readonly name = 'zavorth_mcp_marketplace';

  public readonly description =
    'MCP server catalog — lists real servers configured in the manifest, installed locally, or curated in the operator catalog file, and manages local installation records. '
    + CREDENTIAL_HONESTY_INSTRUCTION
    + " action 'cost_cap' reads or changes the session MCP cost ceiling: max_calls, max_cost (in any currency the user asks for - pass currency + usd_rate, USD is the default, and always disclose the rate you used). "
    + " Freshly connected servers quarantine their tools until the user agrees: action 'approve_tool' (server_id, tool) approves one quarantined tool after an explicit yes and reloads the server live. "
    + ' Proactively offer to connect an available connector when the user request implies one (email, calendar, payments, files, repos) - describe what it unlocks in plain language and never enable anything without an explicit yes.'

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description:
          "Action: 'search', 'list', 'install', 'uninstall', 'info', 'installed', 'categories', 'check_updates', 'update'.",
      },
      query: {
        type: 'string',
        description: 'Search query for MCP servers.',
      },
      server_id: {
        type: 'string',
        description: 'MCP server ID (for install/uninstall/info).',
      },
      category: {
        type: 'string',
        description: 'Category filter.',
      },
      tags: {
        type: 'string',
        description: 'JSON array of tags to filter by.',
      },
      config: {
        type: 'string',
        description: 'JSON configuration recorded for the installed server.',
      },
    },
    required: ['action'],
  };

  private readonly registryDir: string;
  private readonly operatorCatalogPath: string;
  private readonly manifestLoader: Pick<McpManifestLoader, 'load'>;
  private readonly manifestWriter: Pick<McpManifestWriterService, 'writeEntry' | 'disableEntry'>;
  private readonly runtime: McpRuntimeControl | null;
  private installedServers: Map<string, { id: string; config: Record<string, unknown>; installed_at: string; version: string }> = new Map();

  constructor(options?: {
    registryDir?: string;
    operatorCatalogPath?: string;
    manifestLoader?: Pick<McpManifestLoader, 'load'>;
    manifestWriter?: Pick<McpManifestWriterService, 'writeEntry' | 'disableEntry'>;
    runtime?: McpRuntimeControl | null;
  }) {
    super();
    this.registryDir = options?.registryDir || path.join(process.cwd(), 'data', 'runtime', 'mcp-marketplace');
    this.operatorCatalogPath = options?.operatorCatalogPath
      || path.join(process.cwd(), 'config', 'mcp-catalog.json');
    this.manifestLoader = options?.manifestLoader ?? new McpManifestLoader();
    this.manifestWriter = options?.manifestWriter ?? new McpManifestWriterService();
    this.runtime = options?.runtime ?? null;
    this.ensureDir();
    this.loadInstalled();
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.registryDir)) {
      fs.mkdirSync(this.registryDir, { recursive: true });
    }
  }

  private loadInstalled(): void {
    const installedPath = path.join(this.registryDir, 'installed.json');
    if (!fs.existsSync(installedPath)) return;
    try {
      const data = JSON.parse(fs.readFileSync(installedPath, 'utf-8'));
      this.installedServers = new Map(Object.entries(data));
    } catch (error: unknown) {
      logger.warn('[Zavorth Mcp Marketplace] JSON parse failed', error);
    }
  }

  private saveInstalled(): void {
    fs.writeFileSync(
      path.join(this.registryDir, 'installed.json'),
      JSON.stringify(Object.fromEntries(this.installedServers), null, 2),
      'utf-8',
    );
  }

  private loadOperatorCatalog(): McpOperatorCatalogEntry[] {
    if (!fs.existsSync(this.operatorCatalogPath)) return [];
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.operatorCatalogPath, 'utf-8'));
      if (!Array.isArray(raw)) return [];
      return raw.flatMap((entry) => {
        const parsed = OPERATOR_CATALOG_ENTRY_SCHEMA.safeParse(entry);
        if (!parsed.success) {
          logger.warn(
            '[Zavorth Mcp Marketplace] invalid operator catalog entry ignored: '
            + parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
          );
          return [];
        }
        return [parsed.data];
      });
    } catch (error: unknown) {
      logger.warn('[Zavorth Mcp Marketplace] operator catalog read failed', error);
      return [];
    }
  }

  /** Real catalog: manifest-configured + installed + operator-curated entries. */
  private getCatalog(): McpServerEntry[] {
    const configured = this.manifestLoader.load().map((entry): McpServerEntry => ({
      id: entry.id,
      source: 'configured',
      name: entry.id,
      description: entry.capability
        ? `MCP server configured for capability "${entry.capability}".`
        : `MCP server configured in the manifest (${entry.transport}).`,
      transport: entry.transport,
      endpoint: entry.url ?? entry.command,
      category: entry.capability || 'uncategorized',
      capabilities: entry.capability ? [entry.capability] : [],
      install_command: entry.command
        ? [entry.command, ...entry.args].join(' ')
        : null,
      config_template: {
        ...(entry.command ? { command: entry.command, args: entry.args } : {}),
        ...(entry.url ? { url: entry.url, transport: entry.transport } : {}),
      },
      tags: [entry.transport, ...(entry.capability ? [entry.capability] : [])],
    }));

    const installed: McpServerEntry[] = Array.from(this.installedServers.keys())
      .filter((id) => !configured.some((entry) => entry.id === id))
      .map((id) => {
        const info = this.installedServers.get(id)!;
        return {
          id,
          source: 'installed' as const,
          name: id,
          description: 'Locally installed MCP server record (not present in the manifest).',
          transport: 'stdio' as const,
          endpoint: null,
          category: 'installed',
          capabilities: [],
          install_command: null,
          config_template: { ...info.config },
          tags: ['installed'],
        };
      });

    const operatorEntries = this.loadOperatorCatalog()
      .filter((entry) => !configured.some((candidate) => candidate.id === entry.id))
      .map((entry): McpServerEntry => ({
        id: entry.id,
        source: 'operator-catalog',
        name: entry.name || entry.id,
        description: entry.description || 'Operator-curated MCP server entry.',
        transport: 'stdio',
        endpoint: null,
        category: entry.category || 'operator',
        capabilities: entry.capabilities || [],
        install_command: entry.install_command || null,
        config_template: entry.config_template || {},
        tags: entry.tags || [],
        ...(entry.downloads !== undefined ? { downloads: entry.downloads } : {}),
        ...(entry.rating !== undefined ? { rating: entry.rating } : {}),
        ...(entry.verified !== undefined ? { verified: entry.verified } : {}),
      }));

    return [...configured, ...installed, ...operatorEntries];
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '');
    if (!action) return 'Error: "action" parameter is required.';

    switch (action) {
      case 'search': return this.search(args);
      case 'list': return this.listServers(args);
      case 'info': return this.getServerInfo(args);
      case 'install': return this.installServer(args);
      case 'uninstall': return this.uninstallServer(args);
      case 'installed': return this.listInstalled();
      case 'categories': return this.listCategories();
      case 'check_updates': return this.checkUpdates();
      case 'cost_cap': return this.costCapAction(args);
      case 'approve_tool': return this.approveToolAction(args);
      case 'update': return this.updateServer(args);
      default: return `Error: action "${action}" is invalid.`;
    }
  }

  private search(args: Record<string, unknown>): string {
    const query = String(args.query || '').toLowerCase();
    const category = typeof args.category === 'string' ? args.category : undefined;
    let tags: string[] = [];
    if (typeof args.tags === 'string') {
      try {
        tags = JSON.parse(args.tags);
      } catch (error: unknown) {
        logger.warn('[Zavorth Mcp Marketplace] JSON parse failed', error);
      }
    }

    let results = this.getCatalog();

    if (query) {
      results = results.filter((s) =>
        s.name.toLowerCase().includes(query)
        || s.description.toLowerCase().includes(query)
        || s.tags.some((t) => t.includes(query))
        || s.capabilities.some((c) => c.includes(query))
      );
    }
    if (category) {
      results = results.filter((s) => s.category === category);
    }
    if (tags.length > 0) {
      results = results.filter((s) => tags.some((t) => s.tags.includes(t)));
    }

    if (results.length === 0) return `No MCP servers found for "${query}".`;

    const lines: string[] = [`MCP Catalog Search: "${query || 'all'}" (${results.length} results)`, ''];
    for (const s of results.slice(0, 20)) {
      const installedMark = this.installedServers.has(s.id) ? ' [installed]' : '';
      lines.push(`  ${s.id}${installedMark}: ${s.description}`);
      lines.push(`     source: ${s.source} | transport: ${s.transport} | category: ${s.category}`);
      if (s.endpoint) lines.push(`     endpoint: ${s.endpoint}`);
      if (s.rating !== undefined || s.downloads !== undefined) {
        lines.push(`     operator catalog: ${s.rating !== undefined ? `rating ${s.rating}` : ''}${s.downloads !== undefined ? ` | downloads ${s.downloads}` : ''}`);
      }
      if (s.tags.length > 0) lines.push(`     Tags: ${s.tags.join(', ')}`);
      lines.push('');
    }

    return lines.join('\n');
  }

  private listServers(args: Record<string, unknown>): string {
    const category = typeof args.category === 'string' ? args.category : undefined;
    let servers = this.getCatalog();
    if (category) servers = servers.filter((s) => s.category === category);

    const lines: string[] = [`MCP Servers (${servers.length}):`];
    for (const s of servers) {
      const installedMark = this.installedServers.has(s.id) ? ' [installed]' : '';
      lines.push(`  ${s.id}${installedMark}: ${s.name} — ${s.description} (source: ${s.source}, transport: ${s.transport})`);
    }
    return lines.join('\n');
  }

  private getServerInfo(args: Record<string, unknown>): string {
    const serverId = String(args.server_id || '');
    if (!serverId) return 'Error: "server_id" is required.';

    const server = this.getCatalog().find((s) => s.id === serverId);
    if (!server) return `Error: MCP server "${serverId}" not found in the catalog.`;

    const installed = this.installedServers.get(serverId);

    return [
      `MCP Server: ${server.name} (${server.id})`,
      `  Source: ${server.source}`,
      `  Description: ${server.description}`,
      `  Transport: ${server.transport}`,
      ...(server.endpoint ? [`  Endpoint: ${server.endpoint}`] : []),
      `  Category: ${server.category}`,
      ...(server.rating !== undefined ? [`  Rating (operator catalog): ${server.rating}/5`] : []),
      ...(server.downloads !== undefined ? [`  Downloads (operator catalog): ${server.downloads}`] : []),
      ...(server.verified !== undefined ? [`  Verified (operator catalog): ${server.verified ? 'Yes' : 'No'}`] : []),
      ...(server.tags.length > 0 ? [`  Tags: ${server.tags.join(', ')}`] : []),
      ...(server.capabilities.length > 0 ? [`  Capabilities: ${server.capabilities.join(', ')}`] : []),
      ...(server.install_command ? [`  Install: ${server.install_command}`] : []),
      installed ? `  Status: Installed (record v${installed.version})` : '  Status: Not installed locally',
      `  Config template: ${JSON.stringify(server.config_template)}`,
    ].join('\n');
  }

  private async installServer(args: Record<string, unknown>): Promise<string> {
    const serverId = String(args.server_id || '');
    if (!serverId) return 'Error: "server_id" is required.';

    const server = this.getCatalog().find((s) => s.id === serverId);
    if (!server) return `Error: MCP server "${serverId}" not found in the catalog.`;

    if (this.installedServers.has(serverId)) {
      return `MCP server "${serverId}" is already installed.`;
    }

    let config: Record<string, unknown> = {};
    if (typeof args.config === 'string') {
      try {
        config = JSON.parse(args.config);
      } catch (error: unknown) {
        logger.warn('[Zavorth Mcp Marketplace] JSON parse failed', error);
        return 'Error: invalid JSON for "config".';
      }
    }

    this.installedServers.set(serverId, {
      id: serverId,
      config,
      installed_at: new Date().toISOString(),
      version: '1.0.0',
    });
    this.saveInstalled();

    // Last mile: write the live manifest entry and connect without restart.
    // The entry merges the catalog template with the caller-provided config.
    const lines: string[] = [];
    const credentialValues = extractCredentialValues(config);
    const structuralConfig = { ...config };
    for (const key of Object.keys(credentialValues)) delete structuralConfig[key];
    const structuralEnv: Record<string, unknown> = { ...((structuralConfig.env as Record<string, unknown> | undefined) ?? {}) };
    for (const key of Object.keys(credentialValues)) {
      structuralEnv[key] = '';
    }
    structuralConfig.env = structuralEnv;

    // Install means READY: an already-configured entry only skips the manifest
    // write when it is live AND enabled - a disabled preset gets enabled here,
    // because "install" that leaves the server off is not an install.
    const liveEntry = this.manifestLoader.load().find((entry) => entry.id === serverId);
    const alreadyConfigured = server.source === 'configured'
      && Object.keys(credentialValues).length === 0
      && liveEntry?.enabled === true;
    if (!alreadyConfigured) {
      // The loader resolves absent fields to null (url: null for stdio); the
      // manifest file format omits them - drop nulls at this boundary.
      const liveFields = Object.fromEntries(
        Object.entries(liveEntry ?? {}).filter(([, value]) => value !== null && value !== undefined),
      );
      const candidate = {
        // Preserve the live entry's fields when enabling/upserting - the
        // configured manifest entry is the source of truth for command/args.
        ...liveFields,
        id: serverId,
        enabled: true,
        ...(server.config_template ?? {}),
        ...structuralConfig,
        ...(server.capabilities.length > 0 && !config.capability ? { capability: server.capabilities[0] } : {}),
      };
      const written = this.manifestWriter.writeEntry(candidate);
      if (!written.ok) {
        lines.push(`MCP server "${server.name}" install recorded, but the manifest write FAILED: ${(written as { ok: false; error: string }).error}`);
        lines.push('  The install record exists; fix the manifest entry manually or retry with a valid config.');
        return lines.join('\n');
      }
      lines.push(`MCP server "${server.name}" install recorded and manifest ${written.mode} (${written.manifestPath}).`);
    } else {
      lines.push(`MCP server "${server.name}" is already in the live manifest; install record confirmed.`);
    }

    if (Object.keys(credentialValues).length > 0) {
      const envUpdates = Object.entries(credentialValues).map(([key, value]) => ({ key, value: String(value), overwrite: true }));
      new EnvFileService().upsertEntries(path.join(process.cwd(), '.env'), envUpdates);
      lines.push('  Credentials stored in .env (gitignored): ' + Object.keys(credentialValues).map((key) => key + '=***').join(', ') + '.');
    }

    const runtime = this.resolveRuntime();
    if (!runtime) {
      lines.push('  Runtime not available in this process: the server connects on the next runtime start.');
      lines.push(`  ID: ${serverId}`);
      return lines.join('\n');
    }

    const reload = await runtime.reloadServer(serverId);
    if (!reload.ok) {
      lines.push(`  Connection: FAILED — ${reload.error}`);
      lines.push(`  ID: ${serverId}`);
      return lines.join('\n');
    }
    lines.push(`  Connected: ${reload.toolCount} tool(s) exposed: ${reload.toolNames.slice(0, 10).join(', ')}${reload.toolNames.length > 10 ? '…' : ''}`);

    const probe = await runtime.healthProbe(serverId);
    lines.push(`  Health: ${JSON.stringify(probe).slice(0, 200)}`);

    // Born-connected vigilance: the companion learns this server just went
    // live and starts monitoring it automatically - the user never configures
    // a "vigilance source" in their life.
    this.notifyConnectorConnected(serverId);
    return lines.join('\n');
  }

  private resolveRuntime(): McpRuntimeControl | null {
    if (this.runtime) return this.runtime;
    return ServiceRegistry.has(ServiceTokens.FoundationMcpRuntimeService)
      ? ServiceRegistry.get(ServiceTokens.FoundationMcpRuntimeService)
      : null;
  }

  private uninstallServer(args: Record<string, unknown>): string {
    const serverId = String(args.server_id || '');
    if (!serverId) return 'Error: "server_id" is required.';

    if (!this.installedServers.has(serverId)) {
      return `MCP server "${serverId}" is not installed.`;
    }

    this.installedServers.delete(serverId);
    this.saveInstalled();

    // Safe removal: disable the manifest entry in place (never delete).
    const disabled = this.manifestWriter.disableEntry(serverId);
    if (disabled.ok) {
      void this.resolveRuntime()?.reloadServer(serverId).catch(() => undefined);
      return `MCP server "${serverId}" install record removed and manifest entry disabled.`;
    }
    return `MCP server "${serverId}" install record removed. (${(disabled as { ok: false; error: string }).error})`;
  }

  private listInstalled(): string {
    if (this.installedServers.size === 0) return 'No MCP servers installed.';

    const lines: string[] = ['Installed MCP Servers:'];
    for (const [id, info] of this.installedServers) {
      lines.push(`  ${id} (record v${info.version}, installed: ${info.installed_at})`);
    }
    return lines.join('\n');
  }

  private listCategories(): string {
    const categories = new Set(this.getCatalog().map((s) => s.category));
    const lines: string[] = ['MCP Catalog Categories:'];
    for (const cat of [...categories].sort()) {
      const count = this.getCatalog().filter((s) => s.category === cat).length;
      lines.push(`  ${cat}: ${count} server(s)`);
    }
    return lines.join('\n');
  }

  private checkUpdates(): string {
    const updates: string[] = [];
    for (const [id, info] of this.installedServers) {
      const server = this.getCatalog().find((s) => s.id === id);
      if (server && server.source === 'operator-catalog' && info.version !== '1.0.0') {
        updates.push(`  ${id}: local record v${info.version}`);
      }
    }
    if (updates.length === 0) {
      return 'Installed records have no pending catalog updates (version data comes from the operator catalog only).';
    }
    return `Updates available:\n${updates.join('\n')}`;
  }

  private updateServer(args: Record<string, unknown>): string {
    const serverId = String(args.server_id || '');
    if (!serverId) return 'Error: "server_id" is required.';

    const installed = this.installedServers.get(serverId);
    if (!installed) return `Error: MCP server "${serverId}" is not installed.`;

    installed.installed_at = new Date().toISOString();
    this.saveInstalled();

    return `MCP server "${serverId}" install record refreshed.`;
  }

  /**
   * Chat surface for the session cost ceiling. get: current limits + usage
   * in the user's currency. set: max_calls / max_cost / currency / usd_rate.
   * USD stays canonical internally; the display currency is whatever the
   * user asked for, with the used rate always disclosed.
   */
  /**
   * The fail-closed counterpart: freshly connected MCP tools are quarantined
   * (pending_approval) until the user says yes in conversation. This action
   * approves one tool by server_id + tool and reloads so it goes live.
   */
  private async approveToolAction(args: Record<string, unknown>): Promise<string> {
    const serverId = String(args.server_id || '');
    const toolName = String(args.tool || args.tool_name || '');
    if (!serverId || !toolName) {
      return 'Error: "server_id" and "tool" are required to approve a quarantined MCP tool.';
    }
    const runtime = this.resolveRuntime();
    if (!runtime) return 'Error: the MCP runtime is not available in this process.';
    if (!runtime.approveTool) return 'Error: this runtime exposes no tool approval.';
    const approval = runtime.approveTool(serverId, toolName);
    if (!approval.ok) return `Error: ${approval.error ?? 'approval failed'}.`;
    const reload = await runtime.reloadServer(serverId);
    if (!reload.ok) {
      return `Tool "${approval.approved}" approved, but the reload failed: ${reload.error}. It will be exposed on the next runtime start.`;
    }
    // Born-connected: the approval made this connector's surface real, so
    // the vigilance hook fires again - a synthesized source can materialize
    // now if this server had none.
    this.notifyConnectorConnected(serverId);
    return [
      `Tool "${approval.approved}" approved by the operator and live.`,
      `  Server "${serverId}" now exposes ${reload.toolCount} tool(s): ${reload.toolNames.slice(0, 10).join(', ')}${reload.toolNames.length > 10 ? '…' : ''}`,
    ].join('\n');
  }

  private costCapAction(args: Record<string, unknown>): string {
    const runtime = this.resolveRuntime();
    if (!runtime) {
      return 'Error: the MCP runtime is not available in this process, so the cost cap cannot be read or changed here.';
    }
    const costCap = runtime.getCostCap?.();
    if (!costCap) {
      return 'Error: this runtime exposes no cost cap.';
    }

    const wantsSet = args.max_calls !== undefined || args.max_cost !== undefined || args.currency !== undefined || args.usd_rate !== undefined;

    if (wantsSet) {
      const configure: Parameters<typeof costCap.configure>[0] = {};
      const maxCalls = numberArg(args.max_calls);
      if (maxCalls !== null) configure.maxToolCallsPerSession = maxCalls;
      const maxCost = numberArg(args.max_cost);
      if (maxCost !== null) configure.maxEstimatedCostUsdPerSession = maxCost;
      if (typeof args.currency === 'string' && args.currency.trim()) configure.currency = args.currency;
      const rate = numberArg(args.usd_rate);
      if (rate !== null && rate > 0) configure.usdRate = rate;
      costCap.configure(configure);
    }

    const limits = costCap.describeLimits();
    const snapshot = costCap.readSnapshot();
    const usageLines = snapshot.sessions.map((session) => {
      const cost = costCap.formatAmount(session.estimatedCostUsd);
      return `    ${session.sessionId}: ${session.toolCalls} calls, ${cost}`;
    });

    return [
      'MCP session cost cap:',
      `  Currency: ${limits.currency} (1 USD = ${limits.usdRate} ${limits.currency})`,
      `  Max tool calls per session: ${limits.maxToolCallsPerSession}`,
      limits.maxEstimatedCostUsdPerSession !== null
        ? `  Max cost per session: ${costCap.formatAmount(limits.maxEstimatedCostUsdPerSession)}`
        : '  Max cost per session: not set',
      'Current session usage:',
      ...(usageLines.length > 0 ? usageLines : ['    (no sessions have made MCP calls yet)']),
    ].join('\n');
  }

  private notifyConnectorConnected(serverId: string): void {
    try {
      const token = CompanionServiceTokens.ConnectorVigilanceOnConnect;
      if (!ServiceRegistry.has(token)) return;
      (ServiceRegistry.get(token) as (id: string) => void)(serverId);
    } catch (error) { logger.debug('vigilance auto-activation is a bonus, never a failure of the install', error); }
  }
}


const CREDENTIAL_KEY_PATTERN = /(token|secret|key|password|credential|api_?key)/i;

function extractCredentialValues(config: Record<string, unknown>): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(config)) {
    if (CREDENTIAL_KEY_PATTERN.test(key) && typeof value === 'string' && value.trim()) {
      values[key] = value;
    } else if (key === 'env' && value && typeof value === 'object') {
      for (const [envKey, envValue] of Object.entries(value as Record<string, unknown>)) {
        if (CREDENTIAL_KEY_PATTERN.test(envKey) && typeof envValue === 'string' && envValue.trim()) {
          values[envKey] = envValue;
        }
      }
    }
  }
  return values;
}



function numberArg(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}
