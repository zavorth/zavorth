/**
 * ZavorthExternalAgentTool — lets the agent list, inspect, and connect
 * external agents through the central External Agent Gateway. The LLM
 * sees this tool and can query which agents are available, what transports
 * they support, and register new ones — all through the governed system.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { ZavorthExternalAgentGatewayService } from '../../../../../services/ZavorthExternalAgentGatewayService.js';

export interface ZavorthExternalAgentToolOptions {
  readonly gateway?: ZavorthExternalAgentGatewayService | null;
}

export class ZavorthExternalAgentTool extends BaseTool {
  public readonly name = 'zavorth_external_agent';

  public readonly description =
    'Lists and inspects external agent profiles registered in the central gateway. '
    + 'Each profile describes an external agent (Gemini CLI, Claude Code, Codex, etc.) '
    + 'with its transport (cli/http/acp/mcp), capabilities, isolation, and safety gates. '
    + 'Use when the user wants to know which external agents are available or wants to '
    + 'delegate a task to a specific one.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'inspect'],
        description: 'list = show all registered agents; inspect = show details of one agent.',
      },
      agent_id: {
        type: 'string',
        description: 'The agent profile ID to inspect (e.g., "gemini-cli", "claude-code").',
      },
    },
    required: ['action'],
  };

  private readonly gateway: ZavorthExternalAgentGatewayService | null;

  constructor(options?: ZavorthExternalAgentToolOptions) {
    super();
    this.gateway = options?.gateway ?? resolveGatewayFromRegistry();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    if (!this.gateway) {
      throw new Error('External agent gateway is not available in this runtime.');
    }

    const action = readAction(args.action);

    if (action === 'inspect') {
      const agentId = readRequiredString(args.agent_id, 'agent_id');
      return this.inspectAgent(agentId);
    }
    return this.listAgents();
  }

  private listAgents(): string {
    const snapshot = this.gateway!.buildZavorthControlSnapshot();
    const profiles = snapshot.registry?.profiles ?? [];
    if (profiles.length === 0) {
      return '### External Agents\n\nNo external agents registered.';
    }
    const lines = [
      '### External Agents',
      ...profiles.map((profile) =>
        `- **${profile.label}** (\`${profile.id}\`) — adapter: \`${profile.adapter}\`, status: \`${profile.status}\``,
      ),
    ];
    return lines.join('\n');
  }

  private inspectAgent(agentId: string): string {
    const snapshot = this.gateway!.buildZavorthControlSnapshot();
    const profiles = snapshot.registry?.profiles ?? [];
    const profile = profiles.find((p) => p.id === agentId);
    if (!profile) {
      throw new Error(`External agent "${agentId}" not found. Use action "list" to see available agents.`);
    }
    return [
      `### ${profile.label}`,
      `- **ID**: \`${profile.id}\``,
      `- **Adapter**: \`${profile.adapter}\``,
      `- **Status**: \`${profile.status}\``,
      `- **Command**: \`${profile.command ?? '(none)'}\``,
      `- **Endpoint**: \`${profile.endpoint ?? '(none)'}\``,
      `- **Capabilities**: ${profile.allowedCapabilities.join(', ')}`,
      `- **Isolation**: \`${profile.isolation.kind}\``,
      `- **Network**: \`${profile.isolation.network}\``,
      `- **Requires approval**: ${profile.safety.requiresApprovalPerInvocation ? 'yes' : 'no'}`,
    ].join('\n');
  }
}

function readAction(value: unknown): 'list' | 'inspect' {
  if (value === 'list' || value === 'inspect') {
    return value;
  }
  throw new Error('action must be "list" or "inspect".');
}

function readRequiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  return value.trim();
}

function resolveGatewayFromRegistry(): ZavorthExternalAgentGatewayService | null {
  return null;
}
