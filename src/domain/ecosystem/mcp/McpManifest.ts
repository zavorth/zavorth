import fs from 'fs';
import path from 'path';
import { config } from '../../../shared/config/index.js';
import type { McpServerOAuthSpec, McpTransportKind } from './McpTransportFactory.js';

export type McpServerManifestEntry = {
  id: string;
  enabled?: boolean;
  /** Transport kind; defaults to stdio. Remote kinds require `url`. */
  transport?: McpTransportKind;
  /** Required for stdio transports. */
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  allowedEnv?: string[];
  /** Required for remote transports (streamable-http, sse). */
  url?: string;
  headers?: Record<string, string>;
  /** Vault references resolved at connect time; secrets never live in the manifest. */
  headerRefs?: Record<string, string>;
  oauth?: McpServerOAuthSpec;
  capability?: string;
};

export type ResolvedMcpServerManifestEntry = {
  id: string;
  enabled: boolean;
  transport: McpTransportKind;
  command: string | null;
  args: string[];
  env: Record<string, string>;
  allowedEnv: string[];
  url: string | null;
  headers: Record<string, string>;
  headerRefs: Record<string, string>;
  oauth?: McpServerOAuthSpec;
  capability?: string;
};

type TemplateContext = Record<string, string>;

export class McpManifestLoader {
  constructor(
    private readonly manifestPath: string = config.mcpServersManifestPath,
    private readonly templateContext: TemplateContext = McpManifestLoader.createDefaultTemplateContext(),
  ) {}

  public load(): ResolvedMcpServerManifestEntry[] {
    const manifest = this.readManifestFile();
    return manifest.map((entry) => this.resolveEntry(entry));
  }

  public loadEnabled(): ResolvedMcpServerManifestEntry[] {
    return this.load().filter((entry) => entry.enabled);
  }

  private readManifestFile(): McpServerManifestEntry[] {
    const absolutePath = path.resolve(this.manifestPath);
    const raw = fs.readFileSync(absolutePath, 'utf8');
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      throw new Error(`Invalid MCP manifest at ${absolutePath}: content must be a JSON array.`);
    }

    return parsed as McpServerManifestEntry[];
  }

  private resolveEntry(entry: McpServerManifestEntry): ResolvedMcpServerManifestEntry {
    const id = String(entry.id || '').trim();
    if (!id) {
      throw new Error('Each MCP server must define "id" in the manifest.');
    }

    const transport: McpTransportKind = entry.transport || 'stdio';
    const command = entry.command ? this.interpolate(String(entry.command)) : null;
    const url = entry.url ? this.interpolate(String(entry.url)) : null;

    if (transport === 'stdio' && !command) {
      throw new Error(`MCP server "${id}" requires "command" for stdio transport.`);
    }
    if (transport !== 'stdio' && !url) {
      throw new Error(`MCP server "${id}" requires "url" for ${transport} transport.`);
    }

    return {
      id,
      enabled: entry.enabled !== false,
      transport,
      command,
      args: Array.isArray(entry.args) ? entry.args.map((value) => this.interpolate(String(value))) : [],
      env: Object.fromEntries(
        Object.entries(entry.env || {}).map(([key, value]) => [key, this.interpolate(String(value))]),
      ),
      allowedEnv: Array.isArray(entry.allowedEnv)
        ? entry.allowedEnv
          .map((value) => String(value || '').trim())
          .filter(Boolean)
        : [],
      url,
      headers: Object.fromEntries(
        Object.entries(entry.headers || {}).map(([key, value]) => [key, this.interpolate(String(value))]),
      ),
      headerRefs: Object.fromEntries(
        Object.entries(entry.headerRefs || {}).map(([key, value]) => [key, String(value)]),
      ),
      oauth: entry.oauth,
      capability: entry.capability ? this.interpolate(String(entry.capability)) : undefined,
    };
  }

  private interpolate(template: string): string {
    return String(template || '').replace(/\$\{([^}]+)\}/g, (_match, token: string) => {
      const normalized = String(token).trim();

      if (normalized.startsWith('env:')) {
        const envKey = normalized.slice(4).trim();
        return process.env[envKey] || '';
      }

      return this.templateContext[normalized] || '';
    });
  }

  public static createDefaultTemplateContext(): TemplateContext {
    return {
      projectRoot: config.defaultWorkspace,
      defaultWorkspace: config.defaultWorkspace,
      workspaceRoot: config.workspaceRoot,
      npxCommand: process.platform === 'win32' ? 'npx.cmd' : 'npx',
      nodeCommand: process.platform === 'win32' ? 'node.exe' : 'node',
    };
  }
}
