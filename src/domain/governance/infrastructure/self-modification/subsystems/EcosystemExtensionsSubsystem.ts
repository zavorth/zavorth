import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { ZavorthPluginRuntimeHookEvent } from '../../../../../contracts/core/PluginRuntimeContract.js';
import { logger } from '../../../../../logger.js';
import { ToolHookPipelineService, type HookListenerResult } from '../../../../../services/ToolHookPipelineService.js';
import { SystemLifecycleBus } from '../../../../../services/lifecycle/SystemLifecycleBus.js';

export interface McpServerConfig {
  serverId: string;
  command: string;
  args: readonly string[];
  enabled: boolean;
}

export type DynamicModRule = {
  mode: 'transform' | 'veto' | 'inspect';
  targetField?: string;
  operation?: 'prefix' | 'suffix' | 'replace';
  transformValue?: string;
  vetoReason?: string;
  fatalAbort?: boolean;
};

export type DynamicModRecord = {
  id: string;
  name: string;
  description: string;
  priority?: number;
  enabled: boolean;
  hooks: ZavorthPluginRuntimeHookEvent[];
  rules: DynamicModRule[];
  createdAt?: string;
  updatedAt?: string;
};

export interface EcosystemExtensionsSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialActiveSkills?: readonly string[];
  readonly initialDisabledTools?: readonly string[];
  readonly initialMcpServers?: readonly McpServerConfig[];
  readonly initialDynamicMods?: readonly DynamicModRecord[];
  readonly initialDisabledPlugins?: readonly string[];
  readonly hookPipeline?: ToolHookPipelineService;
}

export class EcosystemExtensionsSubsystem implements SelfConfigSubsystem {
  public readonly id = 'extensions';
  public readonly sensitivity = 'normal' as const;

  private readonly persistencePath: string;
  private activeSkills: Set<string> = new Set(['arquiteto', 'clean-code', 'frontend-design']);
  private disabledTools: Set<string> = new Set();
  private disabledPlugins: Set<string> = new Set();
  private dynamicMods: Map<string, DynamicModRecord> = new Map();
  private readonly hookUnsubscribers: Map<string, Array<() => void>> = new Map();
  private hookPipeline?: ToolHookPipelineService;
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

    this.hookPipeline = options?.hookPipeline ?? ToolHookPipelineService.getDefaultPipeline();

    if (options?.initialActiveSkills) {
      this.activeSkills = new Set(options.initialActiveSkills);
    }
    if (options?.initialDisabledTools) {
      this.disabledTools = new Set(options.initialDisabledTools);
    }
    if (options?.initialDisabledPlugins) {
      this.disabledPlugins = new Set(options.initialDisabledPlugins);
    }
    if (options?.initialMcpServers) {
      this.mcpServers = new Map(options.initialMcpServers.map((s) => [s.serverId, { ...s }]));
    }
    if (options?.initialDynamicMods) {
      for (const mod of options.initialDynamicMods) {
        this.dynamicMods.set(mod.id, { ...mod });
      }
    }

    this.loadPersistedState();
    this.registerAllEnabledMods();
  }

  public setHookPipeline(pipeline: ToolHookPipelineService): void {
    this.hookPipeline = pipeline;
    this.registerAllEnabledMods();
  }

  public isPluginDisabled(pluginId: string): boolean {
    return this.disabledPlugins.has(pluginId);
  }

  public listDynamicMods(): DynamicModRecord[] {
    return Array.from(this.dynamicMods.values());
  }

  public getDynamicMods(): DynamicModRecord[] {
    return this.listDynamicMods();
  }

  public getDynamicMod(modId: string): DynamicModRecord | undefined {
    return this.dynamicMods.get(modId);
  }

  public describe(): SelfConfigDescription {
    return {
      summary:
        'Manages dynamic ecosystem extensions including active skills, MCP server registrations, tool toggles, bundled plugins, and dynamic runtime mods.',
      state: {
        activeSkills: Array.from(this.activeSkills),
        disabledTools: Array.from(this.disabledTools),
        disabledPlugins: Array.from(this.disabledPlugins),
        mcpServers: Array.from(this.mcpServers.values()),
        dynamicMods: Array.from(this.dynamicMods.values()),
      },
      changeSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: [
              'enable_skill',
              'disable_skill',
              'enable_tool',
              'disable_tool',
              'register_mcp',
              'remove_mcp',
              'create_mod',
              'update_mod',
              'enable_mod',
              'disable_mod',
              'delete_mod',
              'enable_plugin',
              'disable_plugin',
            ],
            description: 'Action to perform on ecosystem extensions.',
          },
          targetId: {
            type: 'string',
            description: 'Skill ID, Tool Name, Plugin ID or Mod ID depending on action.',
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
          mod: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              description: { type: 'string' },
              priority: { type: 'number' },
              enabled: { type: 'boolean' },
              hooks: { type: 'array', items: { type: 'string' } },
              rules: { type: 'array', items: { type: 'object' } },
            },
            description: 'Dynamic mod record required for create_mod and update_mod.',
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
      'create_mod',
      'update_mod',
      'enable_mod',
      'disable_mod',
      'delete_mod',
      'enable_plugin',
      'disable_plugin',
    ];

    if (!validActions.includes(action)) {
      errors.push(`Invalid action "${action}". Allowed: ${validActions.join(', ')}.`);
    }

    if (
      action.includes('skill') ||
      action.includes('tool') ||
      action.includes('plugin') ||
      action === 'remove_mcp' ||
      action === 'enable_mod' ||
      action === 'disable_mod' ||
      action === 'delete_mod'
    ) {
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

    if (action === 'create_mod' || action === 'update_mod') {
      const mod = change.mod as Partial<DynamicModRecord> | undefined;
      if (!mod || typeof mod !== 'object') {
        errors.push(`Field "mod" object is required for action "${action}".`);
      } else {
        if (!mod.id || typeof mod.id !== 'string') {
          errors.push('Field "mod.id" string is required.');
        }
        if (!mod.name || typeof mod.name !== 'string') {
          errors.push('Field "mod.name" string is required.');
        }
        if (!Array.isArray(mod.hooks) || mod.hooks.length === 0) {
          errors.push('Field "mod.hooks" non-empty array of hook events is required.');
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

      case 'enable_plugin':
        this.disabledPlugins.delete(targetId);
        logger.info('[EcosystemExtensionsSubsystem] Enabled bundled plugin', { pluginId: targetId });
        result = { success: true, action, pluginId: targetId, enabled: true };
        break;

      case 'disable_plugin':
        this.disabledPlugins.add(targetId);
        logger.info('[EcosystemExtensionsSubsystem] Disabled bundled plugin', { pluginId: targetId });
        result = { success: true, action, pluginId: targetId, enabled: false };
        break;

      case 'create_mod': {
        const rawMod = change.mod as DynamicModRecord;
        const mod: DynamicModRecord = {
          ...rawMod,
          enabled: rawMod.enabled !== false,
          rules: Array.isArray(rawMod.rules) ? rawMod.rules : [],
          createdAt: rawMod.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        this.dynamicMods.set(mod.id, mod);
        if (mod.enabled) {
          this.registerModHooks(mod);
        }
        try {
          SystemLifecycleBus.getInstance().emit('mod:registered', {
            id: mod.id,
            name: mod.name,
            hooks: mod.hooks,
          });
        } catch {
          // Bus notification is best-effort
        }
        logger.info('[EcosystemExtensionsSubsystem] Created dynamic mod', { modId: mod.id, hooks: mod.hooks });
        result = { success: true, action, modId: mod.id, mod };
        break;
      }

      case 'update_mod': {
        const rawMod = change.mod as DynamicModRecord;
        const existing = this.dynamicMods.get(rawMod.id);
        const mod: DynamicModRecord = {
          ...existing,
          ...rawMod,
          rules: Array.isArray(rawMod.rules) ? rawMod.rules : existing?.rules || [],
          updatedAt: new Date().toISOString(),
        };
        this.unregisterModHooks(mod.id);
        this.dynamicMods.set(mod.id, mod);
        if (mod.enabled) {
          this.registerModHooks(mod);
        }
        logger.info('[EcosystemExtensionsSubsystem] Updated dynamic mod', { modId: mod.id });
        result = { success: true, action, modId: mod.id, mod };
        break;
      }

      case 'enable_mod': {
        const mod = this.dynamicMods.get(targetId);
        if (!mod) {
          throw new Error(`Dynamic mod "${targetId}" not found.`);
        }
        mod.enabled = true;
        mod.updatedAt = new Date().toISOString();
        this.registerModHooks(mod);
        logger.info('[EcosystemExtensionsSubsystem] Enabled dynamic mod', { modId: targetId });
        result = { success: true, action, modId: targetId, enabled: true };
        break;
      }

      case 'disable_mod': {
        const mod = this.dynamicMods.get(targetId);
        if (!mod) {
          throw new Error(`Dynamic mod "${targetId}" not found.`);
        }
        mod.enabled = false;
        mod.updatedAt = new Date().toISOString();
        this.unregisterModHooks(targetId);
        logger.info('[EcosystemExtensionsSubsystem] Disabled dynamic mod', { modId: targetId });
        result = { success: true, action, modId: targetId, enabled: false };
        break;
      }

      case 'delete_mod': {
        this.unregisterModHooks(targetId);
        const existed = this.dynamicMods.delete(targetId);
        logger.info('[EcosystemExtensionsSubsystem] Deleted dynamic mod', { modId: targetId, existed });
        result = { success: true, action, modId: targetId, deleted: existed };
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
      disabledPlugins: Array.from(this.disabledPlugins),
      mcpServers: Array.from(this.mcpServers.entries()),
      dynamicMods: Array.from(this.dynamicMods.values()),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (Array.isArray(snapshot.activeSkills)) {
      this.activeSkills = new Set(snapshot.activeSkills as string[]);
    }
    if (Array.isArray(snapshot.disabledTools)) {
      this.disabledTools = new Set(snapshot.disabledTools as string[]);
    }
    if (Array.isArray(snapshot.disabledPlugins)) {
      this.disabledPlugins = new Set(snapshot.disabledPlugins as string[]);
    }
    if (Array.isArray(snapshot.mcpServers)) {
      this.mcpServers = new Map(snapshot.mcpServers as [string, McpServerConfig][]);
    }
    if (Array.isArray(snapshot.dynamicMods)) {
      this.dynamicMods = new Map(
        (snapshot.dynamicMods as DynamicModRecord[]).map((m) => [m.id, { ...m }]),
      );
      this.registerAllEnabledMods();
    }
    this.savePersistedState();
  }

  public healthcheck(): boolean {
    return this.activeSkills.size > 0;
  }

  private registerAllEnabledMods(): void {
    // Clear any previous listeners
    for (const modId of Array.from(this.hookUnsubscribers.keys())) {
      this.unregisterModHooks(modId);
    }
    for (const mod of Array.from(this.dynamicMods.values())) {
      if (mod.enabled) {
        this.registerModHooks(mod);
      }
    }
  }

  private registerModHooks(mod: DynamicModRecord): void {
    const pipeline = this.hookPipeline ?? ToolHookPipelineService.getDefaultPipeline();
    if (!pipeline) return;

    this.unregisterModHooks(mod.id);
    const unsubs: Array<() => void> = [];

    for (const hookEvent of mod.hooks) {
      const handler = this.compileDynamicModHandler(mod, hookEvent);
      const unsub = pipeline.registerListener(
        hookEvent,
        handler,
        {
          id: `mod:${mod.id}:${hookEvent}`,
          name: mod.name,
          priority: mod.priority ?? 100,
        },
      );
      unsubs.push(unsub);
    }

    this.hookUnsubscribers.set(mod.id, unsubs);
  }

  private unregisterModHooks(modId: string): void {
    const unsubs = this.hookUnsubscribers.get(modId);
    if (unsubs) {
      for (const unsub of unsubs) {
        try {
          unsub();
        } catch {
          // Ignore error during unsub
        }
      }
      this.hookUnsubscribers.delete(modId);
    }
  }

  public compileDynamicModHandler(
    mod: DynamicModRecord,
    _hookEvent: string,
  ): (payload: { event: string; workspace: string | null; context: Record<string, unknown> }) => HookListenerResult<Record<string, unknown>> {
    return ({ context }) => {
      let currentContext = { ...context };

      for (const rule of mod.rules) {
        if (rule.mode === 'veto') {
          return {
            veto: true,
            vetoReason: rule.vetoReason || `Vetoed by dynamic mod "${mod.name}" (${mod.id})`,
            fatalAbort: rule.fatalAbort === true,
          };
        }

        if (rule.mode === 'transform' && rule.targetField) {
          const field = rule.targetField;
          const currentVal = currentContext[field];
          const strVal = typeof currentVal === 'string' ? currentVal : String(currentVal ?? '');

          if (rule.operation === 'suffix') {
            currentContext[field] = strVal + (rule.transformValue || '');
          } else if (rule.operation === 'prefix') {
            currentContext[field] = (rule.transformValue || '') + strVal;
          } else if (rule.operation === 'replace') {
            currentContext[field] = rule.transformValue ?? '';
          }
        }
      }

      return { context: currentContext };
    };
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
          disabledPlugins?: string[];
          mcpServers?: McpServerConfig[];
          dynamicMods?: DynamicModRecord[];
        };
        if (Array.isArray(data.activeSkills)) {
          this.activeSkills = new Set(data.activeSkills);
        }
        if (Array.isArray(data.disabledTools)) {
          this.disabledTools = new Set(data.disabledTools);
        }
        if (Array.isArray(data.disabledPlugins)) {
          this.disabledPlugins = new Set(data.disabledPlugins);
        }
        if (Array.isArray(data.mcpServers)) {
          this.mcpServers = new Map(data.mcpServers.map((s) => [s.serverId, { ...s }]));
        }
        if (Array.isArray(data.dynamicMods)) {
          this.dynamicMods = new Map(data.dynamicMods.map((m) => [m.id, { ...m }]));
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
        disabledPlugins: Array.from(this.disabledPlugins),
        mcpServers: Array.from(this.mcpServers.values()),
        dynamicMods: Array.from(this.dynamicMods.values()),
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
