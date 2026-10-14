import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';

export interface McpServerConfig {
  serverId: string;
  command: string;
  args: readonly string[];
  enabled: boolean;
}

export interface EcosystemExtensionsSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialActiveSkills?: readonly string[];
  readonly initialDisabledTools?: readonly string[];
  readonly initialMcpServers?: readonly McpServerConfig[];
}

export class EcosystemExtensionsSubsystem implements SelfConfigSubsystem {
  public readonly id = 'extensions';
  public readonly sensitivity = 'normal' as const;

  private readonly persistencePath: string;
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

  constructor(options?: EcosystemExtensionsSubsystemOptions) {
    this.persistencePath =
      options?.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'extensions.json');

    if (options?.initialActiveSkills) {
      this.activeSkills = new Set(options.initialActiveSkills);
    }
    if (options?.initialDisabledTools) {
      this.disabledTools = new Set(options.initialDisabledTools);
    }
    if (options?.initialMcpServers) {
      this.mcpServers = new Map(options.initialMcpServers.map((s) => [s.serverId, { ...s }]));
    }

    this.loadPersistedState();
  }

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

    let result: Record<string, unknown>;
    switch (action) {
      case 'enable_skill':
        this.activeSkills.add(targetId);
        result = { success: true, action, skill: targetId, activeSkills: Array.from(this.activeSkills) };
        break;

      case 'disable_skill':
        this.activeSkills.delete(targetId);
        result = { success: true, action, skill: targetId, activeSkills: Array.from(this.activeSkills) };
        break;

      case 'disable_tool':
        this.disabledTools.add(targetId);
        result = { success: true, action, tool: targetId, disabled: true };
        break;

      case 'enable_tool':
        this.disabledTools.delete(targetId);
        result = { success: true, action, tool: targetId, disabled: false };
        break;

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
        result = { success: true, action, serverId: mcp.serverId };
        break;
      }

      case 'remove_mcp': {
        const existed = this.mcpServers.delete(targetId);
        result = { success: true, action, serverId: targetId, removed: existed };
        break;
      }

      default:
        throw new Error(`Unhandled action: ${action}`);
    }

    this.savePersistedState();
    return result;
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
    this.savePersistedState();
  }

  public healthcheck(): boolean {
    return this.activeSkills.size > 0;
  }

  private loadPersistedState(): void {
    try {
      if (!fs.existsSync(this.persistencePath)) {
        return;
      }
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        const data = parsed as {
          activeSkills?: string[];
          disabledTools?: string[];
          mcpServers?: McpServerConfig[];
        };
        if (Array.isArray(data.activeSkills)) {
          this.activeSkills = new Set(data.activeSkills);
        }
        if (Array.isArray(data.disabledTools)) {
          this.disabledTools = new Set(data.disabledTools);
        }
        if (Array.isArray(data.mcpServers)) {
          this.mcpServers = new Map(data.mcpServers.map((s) => [s.serverId, { ...s }]));
        }
      }
    } catch (error: unknown) {
      logger.warn('[EcosystemExtensionsSubsystem] Failed to load persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private savePersistedState(): void {
    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      const record = {
        activeSkills: Array.from(this.activeSkills),
        disabledTools: Array.from(this.disabledTools),
        mcpServers: Array.from(this.mcpServers.values()),
      };
      fs.writeFileSync(this.persistencePath, JSON.stringify(record, null, 2), 'utf8');
    } catch (error: unknown) {
      logger.warn('[EcosystemExtensionsSubsystem] Failed to save persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
