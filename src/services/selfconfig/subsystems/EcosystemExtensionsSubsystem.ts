import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../logger.js';

export interface McpServerConfig {
  serverId: string;
  command: string;
  args: readonly string[];
  enabled: boolean;
}

export class EcosystemExtensionsSubsystem implements SelfConfigSubsystem {
  public readonly id = 'extensions';
  public readonly sensitivity = 'normal' as const;

  private activeSkills: Set<string> = new Set(['arquiteto', 'clean-code', 'frontend-design']);
  private disabledTools: Set<string> = new Set();
  private mcpServers: Map<string, McpServerConfig> = new Map([
    [
      'filesystem',
      {
        serverId: 'filesystem',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem'],
        enabled: true,
      },
    ],
  ]);

  public describe(): SelfConfigDescription {
    return {
      summary: 'Manages dynamic ecosystem extensions including active skills, MCP server registrations, and tool enable/disable toggles.',
      state: {
        activeSkills: Array.from(this.activeSkills),
        disabledTools: Array.from(this.disabledTools),
        mcpServers: Array.from(this.mcpServers.values()),
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['enable_skill', 'disable_skill', 'enable_tool', 'disable_tool', 'register_mcp', 'remove_mcp'],
            description: 'Action to perform on ecosystem extensions.',
          },
          targetId: {
            type: 'string',
            description: 'Skill ID or Tool Name depending on action.',
          },
          mcpServer: {
            type: 'object',
            properties: {
              serverId: { type: 'string' },
              command: { type: 'string' },
              args: { type: 'array', items: { type: 'string' } },
            },
            description: 'MCP server definition required for register_mcp.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const action = typeof change.action === 'string' ? change.action.trim() : '';

    const validActions = [
      'enable_skill',
      'disable_skill',
      'enable_tool',
      'disable_tool',
      'register_mcp',
      'remove_mcp',
    ];

    if (!validActions.includes(action)) {
      errors.push(`Invalid action "${action}". Allowed: ${validActions.join(', ')}.`);
    }

    if (action.includes('skill') || action.includes('tool') || action === 'remove_mcp') {
      if (typeof change.targetId !== 'string' || !change.targetId.trim()) {
        errors.push(`Field "targetId" is required for action "${action}".`);
      }
    }

    if (action === 'register_mcp') {
      const mcp = change.mcpServer as Partial<McpServerConfig> | undefined;
      if (!mcp || typeof mcp !== 'object') {
        errors.push('Field "mcpServer" object is required for register_mcp.');
      } else {
        if (!mcp.serverId || typeof mcp.serverId !== 'string') {
          errors.push('Field "mcpServer.serverId" is required.');
        }
        if (!mcp.command || typeof mcp.command !== 'string') {
          errors.push('Field "mcpServer.command" is required.');
        }
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const action = String(change.action).trim();
    const targetId = typeof change.targetId === 'string' ? change.targetId.trim() : '';

    switch (action) {
      case 'enable_skill':
        this.activeSkills.add(targetId);
        return { success: true, action, skill: targetId, activeSkills: Array.from(this.activeSkills) };

      case 'disable_skill':
        this.activeSkills.delete(targetId);
        return { success: true, action, skill: targetId, activeSkills: Array.from(this.activeSkills) };

      case 'disable_tool':
        this.disabledTools.add(targetId);
        return { success: true, action, tool: targetId, disabled: true };

      case 'enable_tool':
        this.disabledTools.delete(targetId);
        return { success: true, action, tool: targetId, disabled: false };

      case 'register_mcp': {
        const mcp = change.mcpServer as { serverId: string; command: string; args?: string[] };
        const record: McpServerConfig = {
          serverId: mcp.serverId,
          command: mcp.command,
          args: mcp.args || [],
          enabled: true,
        };
        this.mcpServers.set(mcp.serverId, record);
        logger.info('[EcosystemExtensionsSubsystem] Registered MCP server', { serverId: mcp.serverId });
        return { success: true, action, serverId: mcp.serverId };
      }

      case 'remove_mcp': {
        const existed = this.mcpServers.delete(targetId);
        return { success: true, action, serverId: targetId, removed: existed };
      }

      default:
        throw new Error(`Unhandled action: ${action}`);
    }
  }

  public snapshot(): Record<string, unknown> {
    return {
      activeSkills: Array.from(this.activeSkills),
      disabledTools: Array.from(this.disabledTools),
      mcpServers: Array.from(this.mcpServers.entries()),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (Array.isArray(snapshot.activeSkills)) {
      this.activeSkills = new Set(snapshot.activeSkills as string[]);
    }
    if (Array.isArray(snapshot.disabledTools)) {
      this.disabledTools = new Set(snapshot.disabledTools as string[]);
    }
    if (Array.isArray(snapshot.mcpServers)) {
      this.mcpServers = new Map(snapshot.mcpServers as [string, McpServerConfig][]);
    }
  }

  public healthcheck(): boolean {
    return this.activeSkills.size > 0;
  }
}
