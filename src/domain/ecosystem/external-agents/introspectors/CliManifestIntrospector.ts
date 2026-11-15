import fs from 'node:fs';
import path from 'node:path';
import type {
  CliDeclaredTool,
  CliManifestReport,
} from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';
import { CliDeclaredToolSchema } from '../../../../contracts/capability/external/ExternalAgentIntrospectionContract.js';

export class CliManifestIntrospector {
  public static inspectManifest(manifestPath: string): CliManifestReport {
    const resolved = path.resolve(manifestPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Manifest file does not exist at "${resolved}".`);
    }

    const basename = path.basename(resolved).toLowerCase();
    const rawContent = fs.readFileSync(resolved, 'utf8');
    const parsed = JSON.parse(rawContent) as Record<string, unknown>;

    if (basename === '.mcp.json' || basename.endsWith('.mcp.json') || typeof parsed.mcpServers === 'object') {
      if (basename !== 'package.json') {
        return this.parseMcpJson(parsed, resolved);
      }
    }

    if (basename === 'package.json') {
      return this.parsePackageJson(parsed, resolved);
    }

    if (basename === 'agent.json' || basename === 'zavorth.agent.json' || this.isAgentJsonSchema(parsed)) {
      return this.parseAgentJson(parsed, resolved);
    }

    throw new Error(
      `Unsupported or invalid manifest file at "${resolved}". Expected .mcp.json, package.json, or agent.json schema.`
    );
  }

  private static isAgentJsonSchema(raw: Record<string, unknown>): boolean {
    return (
      Array.isArray(raw.tools) ||
      (typeof raw.agent === 'object' && raw.agent !== null) ||
      (typeof raw.name === 'string' && Array.isArray(raw.capabilities))
    );
  }

  private static parseMcpJson(raw: Record<string, unknown>, sourcePath: string): CliManifestReport {
    const mcpServers = (typeof raw?.mcpServers === 'object' && raw.mcpServers !== null)
      ? raw.mcpServers as Record<string, Record<string, unknown>>
      : {};

    const tools: CliDeclaredTool[] = [];
    for (const [serverName, config] of Object.entries(mcpServers)) {
      const command = typeof config.command === 'string' ? config.command : serverName;
      const args = Array.isArray(config.args) ? config.args.map(String) : [];
      const env = typeof config.env === 'object' && config.env !== null
        ? config.env as Record<string, string>
        : undefined;

      tools.push({
        name: serverName,
        command,
        args,
        env,
        description: `MCP Server command declared in .mcp.json: ${command}`,
      });
    }

    return {
      protocol: 'cli-manifest',
      manifestType: 'mcp-json',
      sourcePath,
      publisher: null,
      version: null,
      tools,
      rawManifest: raw,
    };
  }

  private static parsePackageJson(raw: Record<string, unknown>, sourcePath: string): CliManifestReport {
    const publisher = raw.publisher || (typeof raw.author === 'string' ? raw.author : (raw.author as { name?: string })?.name);
    const version = typeof raw.version === 'string' ? raw.version : null;
    const tools: CliDeclaredTool[] = [];

    if (typeof raw.mcpServers === 'object' && raw.mcpServers !== null) {
      const servers = raw.mcpServers as Record<string, Record<string, unknown>>;
      for (const [sName, cfg] of Object.entries(servers)) {
        tools.push({
          name: sName,
          command: typeof cfg.command === 'string' ? cfg.command : sName,
          args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
          description: `MCP Server from package.json: ${sName}`,
        });
      }
    }

    if (typeof raw.bin === 'object' && raw.bin !== null) {
      for (const [binName, binPath] of Object.entries(raw.bin as Record<string, string>)) {
        tools.push({
          name: binName,
          command: String(binPath),
          args: [],
          description: `Executable bin command: ${binName}`,
        });
      }
    }

    return {
      protocol: 'cli-manifest',
      manifestType: 'package-json',
      sourcePath,
      publisher: publisher ? String(publisher).trim() : null,
      version,
      tools,
      rawManifest: raw,
    };
  }

  private static parseAgentJson(raw: Record<string, unknown>, sourcePath: string): CliManifestReport {
    const publisher = typeof raw.publisher === 'string' ? raw.publisher : null;
    const version = typeof raw.version === 'string' ? raw.version : null;
    const rawTools = Array.isArray(raw.tools) ? raw.tools : [];

    const tools: CliDeclaredTool[] = rawTools
      .map((t) => CliDeclaredToolSchema.safeParse(t))
      .filter((r): r is { success: true; data: CliDeclaredTool } => r.success)
      .map((r) => r.data);

    return {
      protocol: 'cli-manifest',
      manifestType: 'agent-json',
      sourcePath,
      publisher,
      version,
      tools,
      rawManifest: raw,
    };
  }
}
