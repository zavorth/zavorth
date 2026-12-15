/**
 * BotManageTool — Agnostic, persistent bot and persona management tool.
 *
 * Bridges the LLM agent runtime to the host's canonical PersonaRegistryService
 * (~/.zavorth/bots/<id>/persona.json) through a decoupled port interface so
 * coordinator or chat agents can list, inspect, create, update identity, and
 * remove persistent bots from any conversation surface.
 */

import path from 'node:path';
import { z } from 'zod';
import { resolveZavorthHomeDir } from '../../../shared/config/zavorthPaths.js';
import { BaseTool } from './BaseTool.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';
import type {
  CreatePersonaInput,
  Persona,
  PersonaIsolationMode,
  UpdatePersonaInput,
} from '../../execution/infrastructure/agent/roster/PersonaContract.js';
import { sanitizePersonaId } from '../../execution/infrastructure/agent/roster/PersonaContract.js';
import { PersonaRegistryService } from '../../execution/infrastructure/agent/roster/PersonaRegistryService.js';

export interface BotPersonaStorePort {
  initialize(): Promise<void>;
  listPersonas(): Persona[];
  getPersona(id: string): Persona | null;
  hasPersona(id: string): boolean;
  registerPersona(input: CreatePersonaInput): Promise<Persona>;
  updatePersona(id: string, updates: UpdatePersonaInput): Promise<Persona>;
  deletePersona(id: string): Promise<boolean>;
}

const ISOLATION_MODES: readonly PersonaIsolationMode[] = [
  'direct',
  'temp-worktree',
  'docker',
  'wsl',
  'external-sandbox',
];

export const botManageArgsSchema = z.object({
  action: z.enum([
    'list',
    'get',
    'inspect',
    'create',
    'update',
    'edit_identity',
    'delete',
  ]),
  agentId: z.string().trim().min(1).max(80).optional(),
  target: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  role: z.string().trim().min(1).max(200).optional(),
  systemPrompt: z.string().trim().min(1).max(16000).optional(),
  avatar: z.string().trim().min(1).max(64).optional(),
  modelPreference: z.string().trim().min(1).max(160).nullable().optional(),
  isolationMode: z.enum(['direct', 'temp-worktree', 'docker', 'wsl', 'external-sandbox']).optional(),
  allowedTools: z.array(z.string().trim().min(1)).nullable().optional(),
  mayAddress: z.array(z.string().trim().min(1)).nullable().optional(),
  posture: z.record(z.string().min(1), z.number().min(0).max(1)).optional(),
});

export type BotManageArgs = z.infer<typeof botManageArgsSchema>;

export interface BotManageToolOptions {
  readonly store?: BotPersonaStorePort;
  readonly storageDir?: string;
}

function resolveDefaultBotStorageDir(): string {
  return path.join(resolveZavorthHomeDir(), 'bots');
}

function serializeBotSummary(persona: Persona): Record<string, unknown> {
  return {
    id: persona.id,
    name: persona.name,
    role: persona.role,
    avatar: persona.avatar,
    systemPrompt: persona.systemPrompt,
    modelPreference: persona.modelPreference ?? null,
    isolationMode: persona.isolationMode,
    allowedTools: persona.allowedTools ?? null,
    mayAddress: persona.mayAddress ?? [],
    posture: persona.posture ?? {},
    createdAt: persona.createdAt,
    updatedAt: persona.updatedAt,
  };
}

export class BotManageTool extends BaseTool {
  public readonly name = 'bot_manage';
  public readonly description =
    'Creates, inspects, updates identity/persona, lists, and deletes persistent autonomous bots in the workspace bot directory so they appear in the Bots tab and are addressable across all surfaces.';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'agent-runtime',
      requiredTrustLevel: 'workspace_write',
      tags: ['bot', 'persona', 'identity', 'agent'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'get', 'inspect', 'create', 'update', 'edit_identity', 'delete'],
        description:
          'Operation to execute: list all bots, get/inspect one bot, create a new persistent bot, update/edit_identity of an existing bot, or delete a bot.',
      },
      agentId: {
        type: 'string',
        description: 'Target bot/persona ID (required for get, inspect, update, edit_identity, delete).',
      },
      name: {
        type: 'string',
        description: 'Display name of the bot (required for create; optional for update).',
      },
      role: {
        type: 'string',
        description: 'Functional role or specialty of the bot (e.g. "Security Auditor", "Frontend Architect").',
      },
      systemPrompt: {
        type: 'string',
        description: 'Full behavioral system prompt defining the bot identity and instructions.',
      },
      avatar: {
        type: 'string',
        description: 'Optional icon/avatar identifier (default: "robot").',
      },
      modelPreference: {
        type: 'string',
        description: 'Optional model profile or provider-agnostic model identifier.',
      },
      isolationMode: {
        type: 'string',
        enum: [...ISOLATION_MODES],
        description: 'Execution isolation posture: direct, temp-worktree, docker, wsl, or external-sandbox.',
      },
      allowedTools: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional allowlist of tool names this bot may invoke.',
      },
      mayAddress: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional list of peer bot IDs this bot may hand off tasks to.',
      },
      posture: {
        type: 'object',
        description: 'Optional numeric behavioral posture traits (0..1), e.g. { caution: 0.6, directness: 0.9 }.',
      },
    },
    required: ['action'],
  };

  private readonly store: BotPersonaStorePort;

  constructor(options?: BotManageToolOptions) {
    super();
    this.store =
      options?.store ??
      new PersonaRegistryService({
        storageDir: options?.storageDir ?? resolveDefaultBotStorageDir(),
      });
  }

  public async execute(rawArgs: Record<string, unknown>): Promise<string> {
    const parsed = botManageArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return JSON.stringify({
        ok: false,
        error: 'Invalid bot_manage arguments.',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const args = parsed.data;
    await this.store.initialize();
    const targetId = args.agentId ?? args.target;

    switch (args.action) {
      case 'list': {
        const bots = this.store.listPersonas().map(serializeBotSummary);
        return JSON.stringify({ ok: true, action: 'list', count: bots.length, bots });
      }

      case 'get':
      case 'inspect': {
        if (!targetId) {
          return JSON.stringify({
            ok: false,
            action: args.action,
            error: 'agentId is required to inspect a bot.',
          });
        }
        const bot = this.store.getPersona(targetId);
        if (!bot) {
          return JSON.stringify({
            ok: false,
            action: args.action,
            error: `Bot not found: ${targetId}`,
          });
        }
        return JSON.stringify({
          ok: true,
          action: args.action,
          bot: serializeBotSummary(bot),
        });
      }

      case 'create': {
        if (!args.name) {
          return JSON.stringify({
            ok: false,
            action: 'create',
            error: 'name is required to create a persistent bot.',
          });
        }

        const id = this.deriveUniqueId(args.agentId ?? args.name);
        const role = args.role ?? args.name;
        const systemPrompt =
          args.systemPrompt ?? `You are ${args.name}, specialized in ${role}.`;

        const created = await this.store.registerPersona({
          id,
          name: args.name,
          role,
          avatar: args.avatar ?? 'robot',
          systemPrompt,
          modelPreference: args.modelPreference ?? null,
          isolationMode: args.isolationMode ?? 'direct',
          allowedTools: args.allowedTools ?? null,
          mayAddress: args.mayAddress ?? null,
          posture: args.posture,
        });

        return JSON.stringify({
          ok: true,
          action: 'create',
          bot: serializeBotSummary(created),
        });
      }

      case 'update':
      case 'edit_identity': {
        if (!targetId) {
          return JSON.stringify({
            ok: false,
            action: args.action,
            error: 'agentId is required to update a bot identity.',
          });
        }
        if (!this.store.hasPersona(targetId)) {
          return JSON.stringify({
            ok: false,
            action: args.action,
            error: `Bot not found: ${targetId}`,
          });
        }

        const updated = await this.store.updatePersona(targetId, {
          name: args.name,
          role: args.role,
          avatar: args.avatar,
          systemPrompt: args.systemPrompt,
          modelPreference: args.modelPreference,
          isolationMode: args.isolationMode,
          allowedTools: args.allowedTools,
          mayAddress: args.mayAddress,
          posture: args.posture,
        });

        return JSON.stringify({
          ok: true,
          action: args.action,
          bot: serializeBotSummary(updated),
        });
      }

      case 'delete': {
        if (!targetId) {
          return JSON.stringify({
            ok: false,
            action: 'delete',
            error: 'agentId is required to delete a bot.',
          });
        }
        const deleted = await this.store.deletePersona(targetId);
        return JSON.stringify({
          ok: deleted,
          action: 'delete',
          deletedId: deleted ? sanitizePersonaId(targetId) : null,
          ...(deleted ? {} : { error: `Bot not found: ${targetId}` }),
        });
      }
    }
  }

  private deriveUniqueId(seed: string): string {
    const base = sanitizePersonaId(seed) || `bot-${Date.now().toString(36)}`;
    if (!this.store.hasPersona(base)) {
      return base;
    }
    for (let suffix = 2; suffix < 100; suffix += 1) {
      const candidate = `${base}-${suffix}`;
      if (!this.store.hasPersona(candidate)) {
        return candidate;
      }
    }
    throw new Error(`Unable to derive a unique bot ID from "${seed}".`);
  }
}
