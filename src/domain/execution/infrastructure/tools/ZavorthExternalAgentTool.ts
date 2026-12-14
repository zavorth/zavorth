/**
 * ZavorthExternalAgentTool — lets the agent list, inspect, and connect
 * external agents through the central External Agent Gateway. The LLM
 * sees this tool and can query which agents are available, what transports
 * they support, and register new ones — all through the governed system.
 */

import { BaseTool } from '../../../ecosystem/tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import { ZavorthExternalAgentGatewayService } from '../../application/ZavorthExternalAgentGatewayService.js';
import { getSharedExternalAgentGateway } from '../../application/ExternalAgentGatewayCompositionRoot.js';
import { wrapUntrustedVerbatim } from '../../../security/UntrustedContent.js';

export interface ZavorthExternalAgentToolOptions {
  readonly gateway?: ZavorthExternalAgentGatewayService | null;
}

export class ZavorthExternalAgentTool extends BaseTool {
  public readonly name = 'zavorth_external_agent';

  public readonly description =
    'Lists, inspects, and delegates tasks to external agent profiles registered in the central gateway. '
    + 'Each profile describes an external agent (Gemini CLI, Claude Code, Codex, etc.) '
    + 'with its transport (cli/http/acp/mcp), capabilities, isolation, and safety gates. '
    + 'Use when the user wants to know which external agents are available or wants to '
    + 'delegate a task to a specific one.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'inspect', 'run', 'delegate'],
        description:
          'list = show all registered agents; inspect = show details of one agent; run/delegate = invoke an external agent asynchronously through the governed gateway.',
      },
      agent_id: {
        type: 'string',
        description: 'The agent profile ID to inspect or invoke (e.g., "gemini-cli", "claude-code").',
      },
      prompt: {
        type: 'string',
        description: 'Task prompt to delegate when action is "run" or "delegate".',
      },
      workspace_dir: {
        type: 'string',
        description: 'Optional workspace directory context for the delegated task.',
      },
      approval_granted: {
        type: 'boolean',
        description: 'Explicit human approval flag required for live external agent execution (default false).',
      },
      dry_run: {
        type: 'boolean',
        description: 'When true, plans the invocation without executing an external process.',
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
    if (action === 'run' || action === 'delegate') {
      const agentId = readRequiredString(args.agent_id, 'agent_id');
      const rawPrompt = readRequiredString(args.prompt, 'prompt');
      const workspaceDir = typeof args.workspace_dir === 'string' && args.workspace_dir.trim()
        ? args.workspace_dir.trim()
        : undefined;
      const prompt = workspaceDir
        ? `[Workspace: ${workspaceDir}]\n${rawPrompt}`
        : rawPrompt;
      const receipt = await this.gateway.invoke({
        profileId: agentId,
        prompt,
        requestedBy: 'zavorth_external_agent_tool',
        approvalGranted: args.approval_granted === true,
        dryRun: args.dry_run === true,
      });
      const safeOutput = wrapUntrustedVerbatim(
        'untrusted_tool_output',
        receipt.output.text || '',
      );
      return JSON.stringify({
        ok: receipt.status === 'completed' || receipt.status === 'approval-required',
        status: receipt.status,
        agentId,
        workspaceDir: workspaceDir ?? null,
        transportUsed: receipt.execution.transportUsed,
        durationMs: receipt.execution.durationMs,
        output: safeOutput,
      });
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

function readAction(value: unknown): 'list' | 'inspect' | 'run' | 'delegate' {
  if (value === 'list' || value === 'inspect' || value === 'run' || value === 'delegate') {
    return value;
  }
  throw new Error('action must be "list", "inspect", "run", or "delegate".');
}

function readRequiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${field} is required.`);
  }
  return value.trim();
}

function resolveGatewayFromRegistry(): ZavorthExternalAgentGatewayService | null {
  return getSharedExternalAgentGateway();
}
