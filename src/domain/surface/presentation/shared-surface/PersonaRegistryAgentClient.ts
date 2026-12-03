import type {
  GatewayAgentCreateInput,
  GatewayAgentSummary,
  GatewayAgentUpdateInput,
} from '../../../gateway/application/GatewayAgentDirectoryService.js';
import type {
  CreatePersonaInput,
  Persona,
  PersonaIsolationMode,
} from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import {
  PERSONA_ISOLATION_MODES,
  sanitizePersonaId,
} from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { PersonaRegistryService } from '@zavorth/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';

/** The subset of the universal gateway client used by shared-surface command packs. */
export interface SurfaceAgentGatewayClient {
  readonly agents: {
    list(): Promise<GatewayAgentSummary[]>;
    create(input: GatewayAgentCreateInput): Promise<GatewayAgentSummary>;
    get(agentId: string): Promise<GatewayAgentSummary | null>;
    update(input: GatewayAgentUpdateInput): Promise<GatewayAgentSummary | null>;
    delete(agentId: string): Promise<{ ok: boolean; agentId: string }>;
  };
}

function normalizeOptional(value: string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toIsolationMode(value: string | null | undefined): PersonaIsolationMode {
  const trimmed = normalizeOptional(value);
  if (!trimmed) {
    return 'direct';
  }
  if ((PERSONA_ISOLATION_MODES as readonly string[]).includes(trimmed)) {
    return trimmed as PersonaIsolationMode;
  }
  throw new Error(`Invalid isolationMode '${trimmed}'. Valid modes: ${PERSONA_ISOLATION_MODES.join(', ')}`);
}

function toSummary(persona: Persona): GatewayAgentSummary {
  return {
    id: persona.id,
    name: persona.name,
    role: persona.role,
    modelProfile: persona.modelPreference ?? null,
    isolationMode: persona.isolationMode,
    createdAt: persona.createdAt,
    updatedAt: persona.updatedAt,
    mayAddress: persona.mayAddress ?? [],
    allowedTools: persona.allowedTools ?? [],
    avatar: persona.avatar,
    systemPrompt: persona.systemPrompt,
    passiveInspectionEnabled: persona.passiveInspectionEnabled,
  };
}

/**
 * In-process agent directory for surfaces that operate without a remote gateway.
 * The persona registry remains the single source of truth, so the same CRUD
 * semantics apply whether the surface is connected or local-first.
 */
export class PersonaRegistryAgentClient implements SurfaceAgentGatewayClient {
  public readonly agents: SurfaceAgentGatewayClient['agents'];

  public constructor(private readonly registry: PersonaRegistryService) {
    this.agents = {
      list: async () => {
        await this.registry.initialize();
        return this.registry.listPersonas().map(toSummary);
      },
      create: async (input) => this.create(input),
      get: async (agentId) => {
        await this.registry.initialize();
        const persona = this.registry.getPersona(agentId);
        return persona ? toSummary(persona) : null;
      },
      update: async (input) => this.update(input),
      delete: async (agentId) => {
        await this.registry.initialize();
        const ok = await this.registry.deletePersona(agentId);
        return { ok, agentId };
      },
    };
  }

  private async create(input: GatewayAgentCreateInput): Promise<GatewayAgentSummary> {
    const name = String(input.name || '').trim();
    if (!name) {
      throw new Error('agents.create requires a name.');
    }

    await this.registry.initialize();
    const role = normalizeOptional(input.role) ?? name;
    const id = await this.deriveUniqueId(normalizeOptional(input.id) ?? name);
    const personaInput: CreatePersonaInput = {
      id,
      name,
      role,
      systemPrompt: normalizeOptional(input.systemPrompt) ?? `You are ${name}. ${role}`.trim(),
      modelPreference: normalizeOptional(input.modelProfile),
      isolationMode: toIsolationMode(input.isolationMode),
      mayAddress: input.mayAddress ?? null,
      allowedTools: input.allowedTools ? [...input.allowedTools] : null,
    };
    const avatar = normalizeOptional(input.avatar);
    if (avatar) {
      personaInput.avatar = avatar;
    }

    const persona = await this.registry.registerPersona(personaInput);
    return toSummary(persona);
  }

  private async update(input: GatewayAgentUpdateInput): Promise<GatewayAgentSummary | null> {
    const agentId = normalizeOptional(input.agentId);
    if (!agentId) {
      throw new Error('agents.update requires agentId.');
    }

    await this.registry.initialize();
    if (!this.registry.hasPersona(agentId)) {
      return null;
    }

    const persona = await this.registry.updatePersona(agentId, {
      name: normalizeOptional(input.name) ?? undefined,
      role: normalizeOptional(input.role) ?? undefined,
      modelPreference: input.modelProfile === undefined ? undefined : normalizeOptional(input.modelProfile),
      mayAddress: input.mayAddress ?? null,
      posture: input.posture ?? undefined,
    });
    return toSummary(persona);
  }

  private async deriveUniqueId(raw: string): Promise<string> {
    const base = sanitizePersonaId(raw) || `agent-${Date.now().toString(36)}`;
    if (!this.registry.hasPersona(base)) {
      return base;
    }
    for (let suffix = 2; suffix < 100; suffix += 1) {
      const candidate = `${base}-${suffix}`;
      if (!this.registry.hasPersona(candidate)) {
        return candidate;
      }
    }
    throw new Error(`Could not derive a unique id for persona "${raw}".`);
  }
}
