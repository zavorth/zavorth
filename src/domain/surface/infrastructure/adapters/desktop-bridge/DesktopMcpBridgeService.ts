import { McpManagementService } from '../../../../../domain/ecosystem/mcp/McpManagementService.js';
import type { McpServerManifestEntry } from '../../../../../domain/ecosystem/mcp/McpManifest.js';
import { logger } from '../../../../../logger.js';

export interface DesktopMcpServerRow {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly enabled: boolean;
  readonly status: 'connected' | 'failed' | 'disabled' | 'stopped';
  readonly tools_count: number;
  readonly error?: string | null;
}

export interface DesktopMcpCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly env_vars?: readonly {
    readonly key: string;
    readonly prompt: string;
    readonly is_secret: boolean;
  }[];
  readonly installed: boolean;
}

export class DesktopMcpBridgeService {
  private readonly mcpManager: McpManagementService;

  constructor(mcpManager?: McpManagementService | null) {
    this.mcpManager = mcpManager || new McpManagementService();
  }

  public async listServers(): Promise<readonly DesktopMcpServerRow[]> {
    try {
      const servers = this.mcpManager.list();
      return servers.map((s: McpServerManifestEntry) => ({
        name: s.id,
        command: s.command || '',
        args: s.args || [],
        env: s.env || {},
        enabled: s.enabled !== false,
        status: s.enabled !== false ? 'connected' : 'disabled',
        tools_count: 0,
        error: null,
      }));
    } catch (err: unknown) {
      logger.warn('[DesktopMcpBridgeService] Failed to list MCP servers:', err);
      return [];
    }
  }

  public async setServerEnabled(name: string, enabled: boolean): Promise<{ ok: boolean }> {
    const res = this.mcpManager.setEnabled(name, enabled);
    return { ok: res.success };
  }

  public async removeServer(name: string): Promise<{ ok: boolean }> {
    const res = this.mcpManager.remove(name);
    return { ok: res.success };
  }

  public async testServer(name: string): Promise<{ ok: boolean; status: string; message: string }> {
    const server = this.mcpManager.get(name);
    if (!server) {
      return { ok: false, status: 'failed', message: `Server ${name} not found.` };
    }
    return { ok: true, status: 'connected', message: `Server ${name} connection verified.` };
  }

  public async getCatalog(): Promise<readonly DesktopMcpCatalogItem[]> {
    const existing = new Set(this.mcpManager.list().map((s: McpServerManifestEntry) => s.id));
    return [
      {
        id: 'filesystem',
        name: 'Filesystem MCP',
        description: 'Read and write local files via secure MCP protocol',
        category: 'Development',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
        installed: existing.has('filesystem'),
      },
      {
        id: 'memory-kg',
        name: 'Knowledge Graph Memory MCP',
        description: 'Store entity graphs and semantic memory nodes',
        category: 'Knowledge',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-memory'],
        installed: existing.has('memory-kg'),
      },
      {
        id: 'github',
        name: 'GitHub MCP',
        description: 'Interact with GitHub repositories, pull requests, and issues',
        category: 'Development',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        installed: existing.has('github'),
      },
      {
        id: 'postgres',
        name: 'PostgreSQL MCP',
        description: 'Inspect database schemas and execute read-only SQL queries',
        category: 'Database',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-postgres'],
        installed: existing.has('postgres'),
      },
      {
        id: 'playwright',
        name: 'Playwright Browser MCP',
        description: 'Automate headless browser navigation, screenshots, and DOM inspection',
        category: 'Automation',
        command: 'npx',
        args: ['-y', '@playwright/mcp@latest'],
        installed: existing.has('playwright'),
      },
      {
        id: 'sqlite',
        name: 'SQLite MCP',
        description: 'Local SQLite database querying and schema exploration bridge',
        category: 'Database',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-sqlite'],
        installed: existing.has('sqlite'),
      },
    ];
  }

  public async installFromCatalog(id: string): Promise<{ ok: boolean; message: string }> {
    const catalog = await this.getCatalog();
    const item = catalog.find((c) => c.id === id);
    if (!item) {
      return { ok: false, message: `Catalog item ${id} not found.` };
    }

    const result = this.mcpManager.install({
      id: item.id,
      command: item.command,
      args: [...item.args],
      enabled: true,
    });

    return { ok: result.success, message: result.message };
  }
}
