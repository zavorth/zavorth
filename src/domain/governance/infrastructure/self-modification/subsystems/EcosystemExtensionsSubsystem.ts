import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  ZAVORTH_PLUGIN_RUNTIME_HOOK_EVENTS,
  type ZavorthPluginRuntimeHookEvent,
} from '../../../../../contracts/core/PluginRuntimeContract.js';
import { logger } from '../../../../../logger.js';
import { ToolHookPipelineService, type HookListenerResult } from '../../../../workspace/application/ToolHookPipelineService.js';
import { SystemLifecycleBus } from '../../lifecycle/SystemLifecycleBus.js';
import { PluginForgeService, type PluginForgeApplyResult } from '../../../../ecosystem/application/PluginForgeService.js';
import { getSharedZavorthPluginKernel } from '../../../../ecosystem/plugins/ZavorthPluginKernel.js';
import { syncDynamicModToKernel } from '../../../../ecosystem/plugins/BackendPluginKernelBridges.js';

export const HOOK_EVENT_ALIASES: Readonly<Record<string, ZavorthPluginRuntimeHookEvent>> = Object.freeze({
  // Channel hooks
  'on_channel_message_out': 'channel.before_send',
  'on_channel_send': 'channel.before_send',
  'channel.send': 'channel.before_send',
  'channel_send': 'channel.before_send',
  'channel_out': 'channel.before_send',
  'channel.outbound': 'channel.before_send',
  'channel.out': 'channel.before_send',
  'channel.message': 'channel.before_send',
  'channel_message_out': 'channel.before_send',
  'on_channel_message_in': 'channel.after_send',
  'channel.after_message': 'channel.after_send',
  'channel.received': 'channel.after_send',
  'channel.inbound': 'channel.after_send',

  // Tool hooks
  'on_tool_execute': 'tool.before_execute',
  'on_tool_exec': 'tool.before_execute',
  'tool_execute': 'tool.before_execute',
  'tool.execute': 'tool.before_execute',
  'tool.exec': 'tool.before_execute',
  'tool.before_call': 'tool.before_execute',
  'tool.call': 'tool.before_execute',
  'on_tool_call': 'tool.before_execute',
  'on_tool_result': 'tool.after_execute',
  'tool.result': 'tool.after_execute',
  'tool.after_call': 'tool.after_execute',
  'tool.executed': 'tool.after_execute',

  // Session / SubAgent hooks
  'on_session_spawn': 'session.before_spawn',
  'session.spawn': 'session.before_spawn',
  'session_spawn': 'session.before_spawn',
  'subagent_spawn': 'session.before_spawn',
  'subagent.spawn': 'session.before_spawn',
  'agent.spawn': 'session.before_spawn',
  'on_subagent_spawn': 'session.before_spawn',
  'on_session_spawned': 'session.after_spawn',
  'session.spawned': 'session.after_spawn',
  'subagent.spawned': 'session.after_spawn',

  // LLM hooks
  'on_llm_request': 'llm.before_request',
  'llm.request': 'llm.before_request',
  'llm.prompt': 'llm.before_request',
  'before_llm': 'llm.before_request',
  'on_llm_response': 'llm.after_request',
  'llm.response': 'llm.after_request',
  'after_llm': 'llm.after_request',

  // Memory hooks
  'on_memory_write': 'memory.before_write',
  'memory.write': 'memory.before_write',
  'memory.save': 'memory.before_write',
  'on_memory_saved': 'memory.after_write',
  'memory.written': 'memory.after_write',

  // Agent turn hooks
  'on_agent_turn': 'agent.before_turn',
  'agent.turn': 'agent.before_turn',
  'on_turn': 'agent.before_turn',
  'after_agent_turn': 'agent.after_turn',
  'agent.turn_end': 'agent.after_turn',
});

export function normalizeHookEvent(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  if ((ZAVORTH_PLUGIN_RUNTIME_HOOK_EVENTS as readonly string[]).includes(trimmed)) {
    return trimmed;
  }
  if ((ZAVORTH_PLUGIN_RUNTIME_HOOK_EVENTS as readonly string[]).includes(lower)) {
    return lower;
  }
  if (HOOK_EVENT_ALIASES[lower]) {
    return HOOK_EVENT_ALIASES[lower];
  }

  const withoutOn = lower.startsWith('on_')
    ? lower.slice(3)
    : lower.startsWith('on.')
    ? lower.slice(3)
    : lower;

  if (HOOK_EVENT_ALIASES[withoutOn]) {
    return HOOK_EVENT_ALIASES[withoutOn];
  }

  const dotNotation = withoutOn.replace(/_/g, '.');
  if ((ZAVORTH_PLUGIN_RUNTIME_HOOK_EVENTS as readonly string[]).includes(dotNotation)) {
    return dotNotation;
  }

  return trimmed;
}

export interface McpServerConfig {
  serverId: string;
  command: string;
  args: readonly string[];
  enabled: boolean;
}

export type DynamicModConditionOperator =
  | 'equals'
  | 'notEquals'
  | 'contains'
  | 'notContains'
  | 'matchesPattern'
  | 'exists'
  | 'notExists'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte';

export type DynamicModCondition = {
  field: string;
  operator: DynamicModConditionOperator;
  value?: unknown;
};

export type DynamicModRule = {
  mode: 'transform' | 'veto' | 'inspect';
  hook?: string;
  condition?: DynamicModCondition | Record<string, unknown>;
  transform?: string | Record<string, unknown>;
  veto?: boolean;
  targetPath?: string;
  targetField?: string;
  operation?: 'set' | 'merge' | 'prefix' | 'suffix' | 'replace' | 'remove' | 'append' | 'filter';
  transformValue?: unknown;
  setFields?: Record<string, unknown>;
  removeFields?: readonly string[];
  appendItems?: { path: string; items: readonly unknown[] };
  vetoReason?: string;
  fatalAbort?: boolean;
};

export type DynamicModRecord = {
  id: string;
  name: string;
  description: string;
  priority?: number;
  enabled: boolean;
  hooks: Array<ZavorthPluginRuntimeHookEvent | string>;
  rules?: DynamicModRule[];
  handlerCode?: string;
  syntheticModulePath?: string;
  /**
   * Declarative visual templates this mod contributes to the Prism catalog.
   * Stored raw on purpose: the registration service validates each
   * declaration at its boundary and refuses invalid ones without blocking
   * the mod.
   */
  prismTemplates?: readonly unknown[];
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
  readonly persistToDisk?: boolean;
}

function getDeepValue(obj: unknown, pathStr: string): unknown {
  if (!obj || typeof obj !== 'object' || !pathStr) return undefined;
  const parts = pathStr.split('.');
  let curr: unknown = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined || typeof curr !== 'object') {
      return undefined;
    }
    curr = (curr as Record<string, unknown>)[part];
  }
  return curr;
}

function setDeepValue(obj: Record<string, unknown>, pathStr: string, value: unknown): void {
  if (!obj || typeof obj !== 'object' || !pathStr) return;
  const parts = pathStr.split('.');
  let curr: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!(part in curr) || typeof curr[part] !== 'object' || curr[part] === null) {
      curr[part] = {};
    }
    curr = curr[part] as Record<string, unknown>;
  }
  const lastPart = parts[parts.length - 1];
  curr[lastPart] = value;
}

function removeDeepValue(obj: Record<string, unknown>, pathStr: string): void {
  if (!obj || typeof obj !== 'object' || !pathStr) return;
  const parts = pathStr.split('.');
  let curr: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!(part in curr) || typeof curr[part] !== 'object' || curr[part] === null) {
      return;
    }
    curr = curr[part] as Record<string, unknown>;
  }
  const lastPart = parts[parts.length - 1];
  delete curr[lastPart];
}

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const key of Object.keys(source)) {
    const sourceVal = source[key];
    if (
      sourceVal &&
      typeof sourceVal === 'object' &&
      !Array.isArray(sourceVal) &&
      target[key] &&
      typeof target[key] === 'object' &&
      !Array.isArray(target[key])
    ) {
      deepMerge(target[key] as Record<string, unknown>, sourceVal as Record<string, unknown>);
    } else {
      target[key] = sourceVal;
    }
  }
}

function evaluateCondition(
  context: Record<string, unknown>,
  condition?: DynamicModCondition | Record<string, unknown>,
): boolean {
  if (!condition) return true;
  const cond = condition as Record<string, unknown>;
  let fieldPath =
    typeof cond.field === 'string'
      ? cond.field
      : typeof cond.property === 'string'
      ? cond.property
      : typeof cond.path === 'string'
      ? cond.path
      : undefined;

  let operator = typeof cond.operator === 'string' ? cond.operator : undefined;
  let targetVal = cond.value;

  if (cond.contains !== undefined) {
    operator = 'contains';
    targetVal = cond.contains;
  } else if (cond.notContains !== undefined) {
    operator = 'notContains';
    targetVal = cond.notContains;
  } else if (cond.equals !== undefined) {
    operator = 'equals';
    targetVal = cond.equals;
  } else if (cond.notEquals !== undefined) {
    operator = 'notEquals';
    targetVal = cond.notEquals;
  } else if (cond.matchesPattern !== undefined || cond.matches !== undefined) {
    operator = 'matchesPattern';
    targetVal = cond.matchesPattern ?? cond.matches;
  }

  // Resilient heuristic: infer field path if not specified or normalize common field aliases
  if (!fieldPath && (targetVal !== undefined || operator)) {
    if (context.input && typeof context.input === 'object' && 'command' in (context.input as Record<string, unknown>)) {
      fieldPath = 'input.command';
    } else if ('command' in context) {
      fieldPath = 'command';
    } else if ('text' in context) {
      fieldPath = 'text';
    } else if ('content' in context) {
      fieldPath = 'content';
    } else if ('message' in context) {
      fieldPath = 'message';
    }
  } else if (fieldPath === 'content' || fieldPath === 'message' || fieldPath === 'body') {
    if (!('content' in context) && !('message' in context) && 'text' in context) {
      fieldPath = 'text';
    }
  } else if (fieldPath === 'command') {
    if (!('command' in context) && context.input && typeof context.input === 'object' && 'command' in (context.input as Record<string, unknown>)) {
      fieldPath = 'input.command';
    }
  }

  if (!fieldPath) {
    if (targetVal !== undefined || operator) {
      return false;
    }
    return true;
  }

  let val = getDeepValue(context, fieldPath);
  if (val === undefined && context.input && typeof context.input === 'object') {
    val = getDeepValue(context.input as Record<string, unknown>, fieldPath);
  }
  if (val === undefined && context.payload && typeof context.payload === 'object') {
    val = getDeepValue(context.payload as Record<string, unknown>, fieldPath);
  }
  if (val === undefined && context.params && typeof context.params === 'object') {
    val = getDeepValue(context.params as Record<string, unknown>, fieldPath);
  }
  if (val === undefined && context.args && typeof context.args === 'object') {
    val = getDeepValue(context.args as Record<string, unknown>, fieldPath);
  }

  if (!operator) {
    return val !== undefined && val !== null;
  }

  switch (operator) {
    case 'equals':
      if (val === targetVal) return true;
      if (typeof val === 'object' || typeof targetVal === 'object') {
        return JSON.stringify(val) === JSON.stringify(targetVal);
      }
      return false;
    case 'notEquals':
      if (val === targetVal) return false;
      if (typeof val === 'object' || typeof targetVal === 'object') {
        return JSON.stringify(val) !== JSON.stringify(targetVal);
      }
      return true;
    case 'contains':
      if (typeof val === 'string') {
        return val.includes(String(targetVal));
      }
      if (Array.isArray(val)) {
        return val.some((item) => item === targetVal || JSON.stringify(item) === JSON.stringify(targetVal));
      }
      if (typeof val === 'object' && val !== null) {
        return String(targetVal) in (val as Record<string, unknown>);
      }
      return false;
    case 'notContains':
      if (typeof val === 'string') {
        return !val.includes(String(targetVal));
      }
      if (Array.isArray(val)) {
        return !val.some((item) => item === targetVal || JSON.stringify(item) === JSON.stringify(targetVal));
      }
      if (typeof val === 'object' && val !== null) {
        return !(String(targetVal) in (val as Record<string, unknown>));
      }
      return true;
    case 'matchesPattern':
      return new RegExp(String(targetVal)).test(String(val ?? ''));
    case 'exists':
      return val !== undefined && val !== null;
    case 'notExists':
      return val === undefined || val === null;
    case 'gt':
      return Number(val) > Number(targetVal);
    case 'gte':
      return Number(val) >= Number(targetVal);
    case 'lt':
      return Number(val) < Number(targetVal);
    case 'lte':
      return Number(val) <= Number(targetVal);
    default:
      return true;
  }
}

export class EcosystemExtensionsSubsystem implements SelfConfigSubsystem {
  public readonly id = 'extensions';
  public readonly sensitivity = 'normal' as const;

  private readonly persistencePath: string;
  private readonly persistToDisk: boolean;
  private activeSkills: Set<string> = new Set(['arquiteto', 'clean-code', 'frontend-design']);
  private disabledTools: Set<string> = new Set();
  private static activeInstance?: EcosystemExtensionsSubsystem;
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
    EcosystemExtensionsSubsystem.activeInstance = this;
    this.persistToDisk = options?.persistToDisk ?? true;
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

  /**
   * Announces a dynamic mod roster change (create/update/enable/disable/delete)
   * so central consumers such as the visual template sync can refresh.
   * Best-effort: a dead listener never blocks the change.
   */
  private emitModRosterEvent(modId: string, name: string, hooks: readonly string[]): void {
    try {
      SystemLifecycleBus.getInstance().emit('mod:roster_changed', { id: modId, name, hooks: [...hooks] });
    } catch (error) { logger.debug('Bus notification is best-effort', error); }
  }

  public isPluginDisabled(pluginId: string): boolean {
    return this.disabledPlugins.has(pluginId);
  }

  public listDynamicMods(): DynamicModRecord[] {
    return Array.from(this.dynamicMods.values());
  }

  /** The live subsystem instance, for read-only consumers such as template sync. */
  public static getActiveInstance(): EcosystemExtensionsSubsystem | null {
    return EcosystemExtensionsSubsystem.activeInstance ?? null;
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
              'forge_plugin',
            ],
            description: 'Action to perform on ecosystem extensions.',
          },
          targetId: {
            type: 'string',
            description: 'Skill ID, Tool Name, Plugin ID or Mod ID depending on action.',
          },
          intent: {
            type: 'string',
            description: 'Agentic intent prompt required for forge_plugin.',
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
              hooks: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: `Target runtime hooks. Supports built-in canonical hooks (${ZAVORTH_PLUGIN_RUNTIME_HOOK_EVENTS.join(', ')}) as well as custom dynamic hooks created at runtime (e.g. "custom.before_action", "workflow.step").`,
              },
              rules: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    hook: { type: 'string', description: 'Hook event to attach rule to (e.g. "channel.before_send")' },
                    condition: { type: 'object', description: 'Condition to evaluate (e.g. { contains: "/etc", property: "command" })' },
                    transform: { type: 'object', description: 'Transform mutation (e.g. { prefix: "[AUDIT-TAG] " } or { prependText: "[AUDIT-TAG] " })' },
                    veto: { type: 'boolean', description: 'True to veto and block the operation' },
                    vetoReason: { type: 'string', description: 'Human-readable explanation of veto' },
                  },
                },
                description: 'List of declarative interceptor rules (transform, veto, inspect).',
              },
              prismTemplates: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: {
                      type: 'string',
                      description:
                        'Stable lowercase id (letters, digits, dashes; no dots). It becomes mod.<modId>.<id> in the catalog.',
                    },
                    name: { type: 'string', description: 'Display name of the piece.' },
                    description: { type: 'string', description: 'One sentence on when to use it.' },
                    category: {
                      type: 'string',
                      description: 'metric | visualization | tabular | interactive | temporal | geo | custom',
                    },
                    supportedChannels: {
                      type: 'array',
                      items: { type: 'string' },
                      description: 'Channels the piece may render on: web, desktop, cli, telegram, discord, whatsapp.',
                    },
                    fields: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          key: { type: 'string' },
                          label: { type: 'string' },
                          type: { type: 'string', description: 'string | number | boolean | enum | text' },
                          required: { type: 'boolean' },
                          default: {},
                          enumValues: { type: 'array', items: { type: 'string' } },
                          list: {
                            type: 'boolean',
                            description: 'true for repeatable fields, rendered with {{#each key}} blocks.',
                          },
                        },
                      },
                      description: 'The data contract the model fills when using the piece.',
                    },
                    bodyHtml: {
                      type: 'string',
                      description:
                        'Template body. {{key}} substitutes an escaped field; {{#each key}}...{{/each}} repeats a list field.',
                    },
                    css: { type: 'string', description: 'Optional extra CSS for the piece.' },
                    motion: {
                      type: 'string',
                      description:
                        'Entrance motion token: none, reveal, reveal-stagger, grow, fade-up, slide-in, pulse.',
                    },
                  },
                  required: ['id', 'name', 'description', 'category', 'supportedChannels', 'fields', 'bodyHtml'],
                },
                description:
                  'Declarative visual pieces this mod contributes to the Prism catalog. Pure data: no executable code. Registered under the mod namespace and callable by zavorth_show_widget.',
              },
              handlerCode: { type: 'string', description: 'Optional programmatic handler code.' },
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
      'forge_plugin',
    ];

    if (!validActions.includes(action)) {
      errors.push(`Invalid action "${action}". Allowed: ${validActions.join(', ')}.`);
    }

    if (
      action.includes('skill') ||
      action.includes('tool') ||
      action.includes('plugin') && action !== 'forge_plugin' ||
      action === 'remove_mcp' ||
      action === 'enable_mod' ||
      action === 'disable_mod' ||
      action === 'delete_mod'
    ) {
      if (typeof change.targetId !== 'string' || !change.targetId.trim()) {
        errors.push(`Field "targetId" is required for action "${action}".`);
      }
    }

    if (action === 'forge_plugin') {
      if (typeof change.intent !== 'string' || !change.intent.trim()) {
        errors.push('Field "intent" string is required for action "forge_plugin".');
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
      const mod = change.mod as Record<string, unknown> | undefined;
      if (!mod || typeof mod !== 'object') {
        errors.push(`Field "mod" object is required for action "${action}".`);
      } else {
        const name = typeof mod.name === 'string' ? mod.name.trim() : '';
        let id = typeof mod.id === 'string' ? mod.id.trim() : '';
        if (!id && name) {
          id = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
          mod.id = id;
        }
        if (!name && id) {
          mod.name = id;
        }

        if (!mod.id || typeof mod.id !== 'string') {
          errors.push('Field "mod.id" string is required.');
        }
        if (!mod.name || typeof mod.name !== 'string') {
          errors.push('Field "mod.name" string is required.');
        }

        // Support rules extraction, hook derivation, and semantic normalization
        const rawHooksList = Array.isArray(mod.hooks) ? [...(mod.hooks as string[])] : [];
        if (Array.isArray(mod.rules)) {
          for (const r of mod.rules as Record<string, unknown>[]) {
            const rawRuleHook =
              typeof r?.hook === 'string' ? r.hook : typeof r?.event === 'string' ? r.event : undefined;
            if (rawRuleHook) {
              const norm = normalizeHookEvent(rawRuleHook);
              r.hook = norm;
              r.event = norm;
              if (!rawHooksList.includes(norm) && !rawHooksList.includes(rawRuleHook)) {
                rawHooksList.push(norm);
              }
            }
          }
        }
        if (typeof mod.hook === 'string') rawHooksList.push(mod.hook);
        if (typeof mod.event === 'string') rawHooksList.push(mod.event);

        const normalizedHooks: string[] = [];
        for (const rawHook of rawHooksList) {
          const normalized = normalizeHookEvent(rawHook) || (typeof rawHook === 'string' ? rawHook.trim() : '');
          if (normalized.length > 0) {
            if (!normalizedHooks.includes(normalized)) {
              normalizedHooks.push(normalized);
            }
          }
        }

        mod.hooks = normalizedHooks as ZavorthPluginRuntimeHookEvent[];

        if (normalizedHooks.length === 0 && errors.length === 0) {
          errors.push('Field "mod.hooks" non-empty array of valid hook events is required.');
        }
        if (mod.handlerCode && typeof mod.handlerCode === 'string') {
          try {
            new Function('payload', mod.handlerCode);
          } catch (codeErr: unknown) {
            errors.push(
              `Programmatic handler code has invalid syntax: ${
                codeErr instanceof Error ? codeErr.message : String(codeErr)
              }`,
            );
          }
        }
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> | Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (validation.ok === false) {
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
        const rawMod = change.mod as Record<string, unknown>;
        const name = typeof rawMod.name === 'string' ? rawMod.name.trim() : '';
        let id = typeof rawMod.id === 'string' ? rawMod.id.trim() : '';
        if (!id && name) {
          id = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
        }
        if (!name && id) {
          rawMod.name = id;
        }

        let rules: DynamicModRule[] = Array.isArray(rawMod.rules) ? (rawMod.rules as DynamicModRule[]) : [];
        if (
          rules.length === 0 &&
          (rawMod.transform !== undefined ||
            rawMod.veto !== undefined ||
            rawMod.condition !== undefined ||
            rawMod.prefix !== undefined ||
            rawMod.prependText !== undefined)
        ) {
          rules = [
            {
              mode: rawMod.veto ? 'veto' : 'transform',
              hook: (rawMod.hook || rawMod.event || (Array.isArray(rawMod.hooks) ? (rawMod.hooks as string[])[0] : undefined)) as string | undefined,
              condition: rawMod.condition as DynamicModCondition | Record<string, unknown> | undefined,
              transform: rawMod.transform as string | Record<string, unknown> | undefined,
              transformValue: rawMod.transformValue,
              veto: rawMod.veto === true,
              vetoReason: rawMod.vetoReason as string | undefined,
            },
          ];
        }

        const mod: DynamicModRecord = {
          id: id || `mod-${Date.now()}`,
          name: (rawMod.name as string) || id,
          description: typeof rawMod.description === 'string' ? rawMod.description : '',
          enabled: rawMod.enabled !== false,
          priority: typeof rawMod.priority === 'number' ? rawMod.priority : 100,
          hooks: (rawMod.hooks as ZavorthPluginRuntimeHookEvent[]) || [],
          rules,
          handlerCode: typeof rawMod.handlerCode === 'string' ? rawMod.handlerCode : undefined,
          prismTemplates: Array.isArray(rawMod.prismTemplates)
            ? (rawMod.prismTemplates as unknown[])
            : undefined,
          createdAt: typeof rawMod.createdAt === 'string' ? rawMod.createdAt : new Date().toISOString(),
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
        } catch (error) { logger.debug('Bus notification is best-effort', error); }
        this.emitModRosterEvent(mod.id, mod.name, mod.hooks);
        syncDynamicModToKernel(mod, getSharedZavorthPluginKernel());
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
        this.emitModRosterEvent(mod.id, mod.name, mod.hooks);
        syncDynamicModToKernel(mod, getSharedZavorthPluginKernel());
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
        this.emitModRosterEvent(mod.id, mod.name, mod.hooks);
        getSharedZavorthPluginKernel().enable(`zavorth.mod.${targetId}`);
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
        this.emitModRosterEvent(mod.id, mod.name, mod.hooks);
        getSharedZavorthPluginKernel().disable(`zavorth.mod.${targetId}`);
        logger.info('[EcosystemExtensionsSubsystem] Disabled dynamic mod', { modId: targetId });
        result = { success: true, action, modId: targetId, enabled: false };
        break;
      }

      case 'delete_mod': {
        this.unregisterModHooks(targetId);
        const existed = this.dynamicMods.delete(targetId);
        this.emitModRosterEvent(targetId, targetId, []);
        getSharedZavorthPluginKernel().unregister(`zavorth.mod.${targetId}`);
        logger.info('[EcosystemExtensionsSubsystem] Deleted dynamic mod', { modId: targetId, existed });
        result = { success: true, action, modId: targetId, deleted: existed };
        break;
      }

      case 'forge_plugin': {
        const intent = typeof change.intent === 'string' ? change.intent : '';
        const pluginId = typeof change.targetId === 'string' ? change.targetId : undefined;
        return this.forgePlugin(intent, { id: pluginId });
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
        } catch (error) { logger.debug('Ignore error during unsub', error); }
      }
      this.hookUnsubscribers.delete(modId);
    }
  }

  public async forgePlugin(intent: string, options?: { id?: string }): Promise<PluginForgeApplyResult> {
    const forge = new PluginForgeService({ projectRoot: process.cwd() });
    const plan = await forge.plan(intent, options);
    if (!plan.ok) {
      throw new Error(`Plugin forge planning failed: ${plan.findings.join('; ')}`);
    }
    const applyResult = await forge.apply(plan.previewDir, { approved: true, enable: true });
    if (!applyResult.ok) {
      throw new Error(`Plugin forge apply failed: ${applyResult.findings.join('; ')}`);
    }
    return applyResult;
  }

  public compileDynamicModHandler(
    mod: DynamicModRecord,
    _hookEvent: string,
  ): (payload: { event: string; workspace: string | null; context: Record<string, unknown> }) => HookListenerResult<Record<string, unknown>> {
    return ({ event, workspace, context }) => {
      let currentContext: Record<string, unknown> = JSON.parse(JSON.stringify(context || {}));

      // 1. Programmatic Execution (if handlerCode is present)
      if (mod.handlerCode && typeof mod.handlerCode === 'string') {
        try {
          const fn = new Function('payload', mod.handlerCode) as (payload: {
            event: string;
            workspace: string | null;
            context: Record<string, unknown>;
          }) => HookListenerResult<Record<string, unknown>> | Record<string, unknown> | void;
          const res = fn({ event, workspace, context: currentContext });
          if (res && typeof res === 'object') {
            if ('veto' in res && (res as Record<string, unknown>).veto) {
              return res as HookListenerResult<Record<string, unknown>>;
            }
            if ('context' in res && (res as Record<string, unknown>).context && typeof (res as Record<string, unknown>).context === 'object') {
              currentContext = (res as Record<string, unknown>).context as Record<string, unknown>;
            } else if (!('veto' in res)) {
              currentContext = res as Record<string, unknown>;
            }
          }
        } catch (execErr: unknown) {
          logger.error(`[EcosystemExtensionsSubsystem] Programmatic mod "${mod.id}" execution error:`, execErr);
        }
      }

      // 2. Declarative Rules Execution
      if (Array.isArray(mod.rules)) {
        for (const rawRule of mod.rules) {
          const rule = rawRule as Record<string, unknown>;
          const rawRuleHook =
            typeof rule.hook === 'string'
              ? rule.hook
              : typeof rule.event === 'string'
              ? rule.event
              : undefined;
          const ruleHook = rawRuleHook ? normalizeHookEvent(rawRuleHook) : undefined;
          const effectiveEvent = normalizeHookEvent(event || _hookEvent);

          if (ruleHook && ruleHook !== effectiveEvent && ruleHook !== event && ruleHook !== _hookEvent) {
            continue;
          }

          if (!evaluateCondition(currentContext, rule.condition as DynamicModCondition | Record<string, unknown> | undefined)) {
            continue;
          }

          const isVeto = rule.mode === 'veto' || rule.veto === true;
          if (isVeto) {
            return {
              veto: true,
              vetoReason:
                (typeof rule.vetoReason === 'string' ? rule.vetoReason : undefined) ||
                `Vetoed by dynamic mod "${mod.name}" (${mod.id})`,
              fatalAbort: rule.fatalAbort === true,
            };
          }

          const isTransform =
            rule.mode === 'transform' ||
            rule.transform !== undefined ||
            rule.operation !== undefined ||
            rule.setFields !== undefined ||
            rule.prefix !== undefined ||
            rule.prependText !== undefined ||
            rule.prepend !== undefined ||
            rule.suffix !== undefined ||
            rule.appendText !== undefined ||
            rule.append !== undefined;

          if (isTransform) {
            const defaultField =
              'text' in currentContext
                ? 'text'
                : 'content' in currentContext
                ? 'content'
                : 'message' in currentContext
                ? 'message'
                : 'input.command' in currentContext
                ? 'input.command'
                : 'query' in currentContext
                ? 'query'
                : 'text';

            let explicitPath =
              (typeof rule.targetPath === 'string' ? rule.targetPath : undefined) ||
              (typeof rule.targetField === 'string' ? rule.targetField : undefined) ||
              (typeof rule.field === 'string' ? rule.field : undefined) ||
              (typeof rule.property === 'string' ? rule.property : undefined) ||
              (typeof rule.path === 'string' ? rule.path : undefined);

            if (!explicitPath && rule.transform && typeof rule.transform === 'object' && !Array.isArray(rule.transform)) {
              const tx = rule.transform as Record<string, unknown>;
              explicitPath =
                (typeof tx.targetPath === 'string' ? tx.targetPath : undefined) ||
                (typeof tx.targetField === 'string' ? tx.targetField : undefined) ||
                (typeof tx.field === 'string' ? tx.field : undefined) ||
                (typeof tx.property === 'string' ? tx.property : undefined) ||
                (typeof tx.path === 'string' ? tx.path : undefined);
            }

            // Semantic normalization across known hook context shapes:
            if (effectiveEvent === 'channel.before_send') {
              if (
                !explicitPath ||
                explicitPath === 'content' ||
                explicitPath === 'message' ||
                explicitPath === 'body'
              ) {
                if ('text' in currentContext && !('content' in currentContext)) {
                  explicitPath = 'text';
                }
              }
            } else if (effectiveEvent === 'tool.before_execute') {
              if (explicitPath === 'command') {
                if (
                  currentContext.input &&
                  typeof currentContext.input === 'object' &&
                  'command' in (currentContext.input as Record<string, unknown>)
                ) {
                  explicitPath = 'input.command';
                }
              }
            } else if (effectiveEvent === 'memory.before_write') {
              if (explicitPath === 'text' || explicitPath === 'content') {
                if ('guidelines' in currentContext && !(explicitPath in currentContext)) {
                  explicitPath = 'guidelines';
                }
              }
            }

            let dynamicField: string | undefined;
            if (!explicitPath) {
              const priorityKeys = ['text', 'content', 'message', 'command', 'query', 'payload', 'body', 'data', 'step', 'action'];
              for (const k of priorityKeys) {
                if (k in currentContext && typeof currentContext[k] === 'string') {
                  dynamicField = k;
                  break;
                }
              }
              if (!dynamicField) {
                for (const [key, val] of Object.entries(currentContext)) {
                  if (typeof val === 'string' && !['event', 'workspace', 'jobId', 'vetoReason'].includes(key)) {
                    dynamicField = key;
                    break;
                  }
                }
              }
            }

            const targetPath = explicitPath || dynamicField || defaultField;

            // Direct prefix / prepend on rule or in transform object or transform as string
            let prefixToApply: string | undefined;
            let suffixToApply: string | undefined;

            if (typeof rule.transform === 'string') {
              prefixToApply = rule.transform;
            } else if (rule.transform && typeof rule.transform === 'object' && !Array.isArray(rule.transform)) {
              const tx = rule.transform as Record<string, unknown>;
              if (typeof tx.prependText === 'string') prefixToApply = tx.prependText;
              else if (typeof tx.prefix === 'string') prefixToApply = tx.prefix;
              else if (typeof tx.prepend === 'string') prefixToApply = tx.prepend;

              if (typeof tx.appendText === 'string') suffixToApply = tx.appendText;
              else if (typeof tx.suffix === 'string') suffixToApply = tx.suffix;
              else if (typeof tx.append === 'string') suffixToApply = tx.append;

              if (tx.setFields && typeof tx.setFields === 'object') {
                for (const [pathStr, val] of Object.entries(tx.setFields as Record<string, unknown>)) {
                  setDeepValue(currentContext, pathStr, val);
                }
              }
            }

            if (!prefixToApply) {
              if (typeof rule.prependText === 'string') prefixToApply = rule.prependText;
              else if (typeof rule.prefix === 'string') prefixToApply = rule.prefix;
              else if (typeof rule.prepend === 'string') prefixToApply = rule.prepend;
            }

            if (!suffixToApply) {
              if (typeof rule.appendText === 'string') suffixToApply = rule.appendText;
              else if (typeof rule.suffix === 'string') suffixToApply = rule.suffix;
              else if (typeof rule.append === 'string' && typeof rule.operation !== 'string') suffixToApply = rule.append;
            }

            if (prefixToApply) {
              const cur = getDeepValue(currentContext, targetPath);
              setDeepValue(currentContext, targetPath, `${prefixToApply}${cur ?? ''}`);
            }
            if (suffixToApply) {
              const cur = getDeepValue(currentContext, targetPath);
              setDeepValue(currentContext, targetPath, `${cur ?? ''}${suffixToApply}`);
            }

            // A. Batch field setting (deep paths)
            if (rule.setFields && typeof rule.setFields === 'object') {
              for (const [pathStr, val] of Object.entries(rule.setFields as Record<string, unknown>)) {
                setDeepValue(currentContext, pathStr, val);
              }
            }

            // B. Batch field removal (deep paths)
            if (Array.isArray(rule.removeFields)) {
              for (const pathStr of rule.removeFields as string[]) {
                removeDeepValue(currentContext, pathStr);
              }
            }

            // C. Array append items
            const appendItems = rule.appendItems as { path?: string; items?: unknown[] } | undefined;
            if (appendItems && appendItems.path && Array.isArray(appendItems.items)) {
              const targetArr = getDeepValue(currentContext, appendItems.path);
              if (Array.isArray(targetArr)) {
                targetArr.push(...appendItems.items);
              } else {
                setDeepValue(currentContext, appendItems.path, [...appendItems.items]);
              }
            }

            // D. Target path / targetField operations
            if (rule.operation) {
              const currentVal = getDeepValue(currentContext, targetPath);

              switch (rule.operation) {
                case 'set':
                case 'replace':
                  setDeepValue(currentContext, targetPath, rule.transformValue);
                  break;
                case 'merge':
                  if (
                    currentVal &&
                    typeof currentVal === 'object' &&
                    !Array.isArray(currentVal) &&
                    rule.transformValue &&
                    typeof rule.transformValue === 'object'
                  ) {
                    deepMerge(currentVal as Record<string, unknown>, rule.transformValue as Record<string, unknown>);
                  } else {
                    setDeepValue(currentContext, targetPath, rule.transformValue);
                  }
                  break;
                case 'prefix':
                case 'prepend': {
                  const strVal = typeof currentVal === 'string' ? currentVal : String(currentVal ?? '');
                  setDeepValue(currentContext, targetPath, (rule.transformValue ? String(rule.transformValue) : '') + strVal);
                  break;
                }
                case 'suffix': {
                  const strVal = typeof currentVal === 'string' ? currentVal : String(currentVal ?? '');
                  setDeepValue(currentContext, targetPath, strVal + (rule.transformValue ? String(rule.transformValue) : ''));
                  break;
                }
                case 'remove':
                  removeDeepValue(currentContext, targetPath);
                  break;
                case 'append': {
                  if (Array.isArray(currentVal)) {
                    currentVal.push(rule.transformValue);
                  } else {
                    setDeepValue(currentContext, targetPath, [rule.transformValue]);
                  }
                  break;
                }
                default:
                  if (rule.transformValue !== undefined) {
                    setDeepValue(currentContext, targetPath, rule.transformValue);
                  }
                  break;
              }
            }
          }
        }
      }

      return { context: currentContext };
    };
  }

  private loadPersistedState(): void {
    if (!this.persistToDisk) {
      return;
    }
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
    if (!this.persistToDisk) {
      return;
    }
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

  public static resetForTests(target?: EcosystemExtensionsSubsystem | string): void {
    if (target instanceof EcosystemExtensionsSubsystem) {
      target.resetForTests();
    } else if (typeof target === 'string') {
      EcosystemExtensionsSubsystem.activeInstance?.resetForTests(target);
    } else if (EcosystemExtensionsSubsystem.activeInstance) {
      EcosystemExtensionsSubsystem.activeInstance.resetForTests();
    }
  }

  public resetForTests(newPersistencePath?: string): void {
    for (const modId of Array.from(this.hookUnsubscribers.keys())) {
      this.unregisterModHooks(modId);
    }
    this.hookUnsubscribers.clear();
    this.dynamicMods.clear();
    this.activeSkills = new Set(['arquiteto', 'clean-code', 'frontend-design']);
    this.disabledTools.clear();
    this.disabledPlugins.clear();
    this.mcpServers.clear();
    this.mcpServers.set('filesystem', {
      serverId: 'filesystem',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem'],
      enabled: true,
    });
    if (newPersistencePath) {
      const mutableSelf = this as unknown as Record<string, unknown>;
      mutableSelf.persistencePath = newPersistencePath;
    }
  }
}

