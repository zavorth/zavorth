/**
 * Zavorth MCP Doctor Tool.
 * Inspects the REAL state of MCP servers: configured manifest entries, live
 * runtime snapshot, and handshake health probes (real listTools round-trips on
 * connected clients). No ghost registries, no fabricated health data.
 */

import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '@zavorth/domain/providers/domain/ports/ILanguageModelProvider.ts';
import { McpServerDoctorService } from '../../../domain/ecosystem/domain/ecosystem/mcp/McpServerDoctorService.js';
import { McpManifestLoader } from '../domain/ecosystem/mcp/McpManifest.js';
import {
  getPluginOsMcpRuntime,
  type PluginOsMcpRuntimeHandle,
} from '../../../services/PluginOsMcpRuntimeAccess.js';

export type ZavorthMcpDoctorDeps = {
  manifestLoader?: Pick<McpManifestLoader, 'load'>;
  getRuntime?: () => PluginOsMcpRuntimeHandle | null;
};

export class ZavorthMcpDoctorTool extends BaseTool {
  public static readonly name = 'zavorth_mcp_doctor';
  public static readonly description =
    'Inspects the real state of MCP servers: manifest-configured entries, live runtime connection status, tool catalogs, and handshake health probes.';

  public static readonly schema = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string',
        enum: ['inspect_all', 'ping'],
        description:
          'The action to perform: inspect all configured servers, or ping one server for a live handshake probe.',
      },
      serverId: {
        type: 'string',
        description: 'The MCP server id (manifest entry id) for the ping action.',
      },
    },
    required: ['action'] as string[],
  };

  readonly name = ZavorthMcpDoctorTool.name;
  readonly description = ZavorthMcpDoctorTool.description;
  readonly parameters: ToolDefinition['parameters'] = ZavorthMcpDoctorTool.schema;

  private readonly manifestLoader: Pick<McpManifestLoader, 'load'>;
  private readonly getRuntime: () => PluginOsMcpRuntimeHandle | null;

  constructor(deps: ZavorthMcpDoctorDeps = {}) {
    super();
    this.manifestLoader = deps.manifestLoader ?? new McpManifestLoader();
    this.getRuntime = deps.getRuntime ?? getPluginOsMcpRuntime;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '');
    const deps = {
      configured: this.manifestLoader.load(),
      runtime: this.getRuntime(),
    };

    switch (action) {
      case 'inspect_all': {
        const servers = await McpServerDoctorService.inspectAll(deps);
        return JSON.stringify({
          status: 'success',
          action: 'inspect_all',
          totalServers: servers.length,
          servers,
        });
      }

      case 'ping': {
        const serverId = String(args.serverId || '');
        if (!serverId) {
          return JSON.stringify({
            status: 'error',
            message: 'serverId is required to ping an MCP server.',
          });
        }
        const report = await McpServerDoctorService.inspectServer(deps, serverId);
        if (!report) {
          return JSON.stringify({
            status: 'not_found',
            message: `MCP server '${serverId}' is not configured in the manifest.`,
          });
        }
        return JSON.stringify({
          status: 'success',
          action: 'ping',
          server: report,
          message: `Server '${report.name}' is ${report.status} (runtime: ${report.runtimeStatus}${report.latencyMs !== null ? `, handshake latency: ${report.latencyMs}ms` : ''}, tools: ${report.toolCount}).`,
        });
      }

      default:
        return JSON.stringify({
          status: 'error',
          message: `Unknown action: ${String(action)}`,
        });
    }
  }
}
