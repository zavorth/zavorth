/**
 * GatewayAgentDirectoryService — the control socket's window into the real
 * persona registry.
 *
 * Personas are the host's source of truth for bots (the same registry the
 * bot_manage tool, the channels and the BotForge read): one directory per
 * persona under ~/.zavorth/bots with its persona.json. This service maps that
 * registry onto the wire shape agents.list/create/update serve, so every
 * surface sees the same bots instead of a private copy.
 */
import path from 'node:path';
import os from 'node:os';

import { PersonaRegistryService } from '../../execution/infrastructure/agent/roster/PersonaRegistryService.js';
import {
  PERSONA_ISOLATION_MODES,
  type Persona,
  type PersonaIsolationMode,
  sanitizePersonaId,
} from '../../execution/infrastructure/agent/roster/PersonaContract.js';

/** A persona as the control socket presents it. */
export type GatewayAgentSummary = {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly modelProfile: string | null;
  readonly isolationMode: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Which other agents this agent may hand off work to. */
  readonly mayAddress: readonly string[];
  /** Tools the persona is allowed to invoke. */
  readonly allowedTools?: readonly string[];
  /** Avatar identifier used by channel and CLI surfaces. */
  readonly avatar?: string;
  /** Full persona instruction set. */
  readonly systemPrompt?: string;
  /** Whether the persona runs passive background inspection. */
  readonly passiveInspectionEnabled?: boolean;
};

export type GatewayAgentCreateInput = {
  /** Deterministic id compiled from the operator intent, when available. */
  readonly id?: string | null;
  readonly name: string;
  readonly modelProfile?: string | null;
  readonly role?: string | null;
  readonly isolationMode?: string | null;
  /** Which other agents this agent may hand off work to. */
  readonly mayAddress?: readonly string[] | null;
  /** Tools the compiler granted to this persona. */
  readonly allowedTools?: readonly string[] | null;
  /** Instruction set authored by the compiler, when one exists. */
  readonly systemPrompt?: string | null;
  readonly avatar?: string | null;
  readonly passiveInspectionEnabled?: boolean | null;
};

export type GatewayAgentUpdateInput = {
  readonly agentId: string;
  readonly name?: string | null;
  readonly modelProfile?: string | null;
  readonly role?: string | null;
  /** Which other agents this agent may hand off work to. */
  readonly mayAddress?: readonly string[] | null;
  /** Behavioral posture traits (caution, directness, etc.). */
  readonly posture?: Record<string, number> | null;
};

function normalizeOptional(value: string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Narrows the wire's isolation mode onto the contract's own vocabulary.
 */
function toIsolationMode(value: string | null | undefined): PersonaIsolationMode {
  const trimmed = String(value ?? '').trim();
  if (trimmed.length === 0) {
    return 'direct';
  }
  if ((PERSONA_ISOLATION_MODES as readonly string[]).includes(trimmed)) {
    return trimmed as PersonaIsolationMode;
  }
  throw new Error(`Invalid isolationMode '${trimmed}'. Valid modes: ${PERSONA_ISOLATION_MODES.join(', ')}`);
}

function mapPersona(persona: Persona): GatewayAgentSummary {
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
 * Composition seam for the directory. A caller that already owns a registry
 * (the host runtime, or a test with an isolated storage root) can inject it so
 * every surface shares one roster instead of opening a second one.
 */
export type GatewayAgentDirectoryOptions = {
  readonly storageDir?: string;
  readonly registry?: PersonaRegistryService;
};

export class GatewayAgentDirectoryService {
  private readonly registry: PersonaRegistryService;

  constructor(storageDirOrOptions?: string | GatewayAgentDirectoryOptions) {
    const options = typeof storageDirOrOptions === 'string'
      ? { storageDir: storageDirOrOptions }
      : (storageDirOrOptions ?? {});
    this.registry = options.registry ?? new PersonaRegistryService({ storageDir: options.storageDir });
  }

  /** Loads the registry from disk and returns every persona on the wire shape. */
  async list(): Promise<GatewayAgentSummary[]> {
    await this.registry.initialize();
    return this.registry.listPersonas().map(mapPersona);
  }

  /**
   * Creates a persona from a name, deriving a unique id from it. The role
   * defaults to the name until the operator (or the LLM) refines it, so a
   * persona is never born nameless.
   */
  async create(input: GatewayAgentCreateInput): Promise<GatewayAgentSummary> {
    const name = String(input.name || '').trim();
    if (!name) {
      throw new Error('agents.create requires a name.');
    }

    await this.registry.initialize();
    const requestedId = normalizeOptional(input.id);
    const id = await this.deriveUniqueId(requestedId ?? name);
    const persona = await this.registry.registerPersona({
      id,
      name,
      role: normalizeOptional(input.role) ?? name,
      avatar: normalizeOptional(input.avatar) ?? undefined,
      systemPrompt:
        normalizeOptional(input.systemPrompt) ??
        `You are ${name}. ${normalizeOptional(input.role) ?? ''}`.trim(),
      modelPreference: normalizeOptional(input.modelProfile),
      isolationMode: toIsolationMode(input.isolationMode),
      allowedTools: input.allowedTools ? [...input.allowedTools] : null,
      mayAddress: input.mayAddress ?? null,
      passiveInspectionEnabled: input.passiveInspectionEnabled ?? false,
    });
    return mapPersona(persona);
  }

  /** Patches a persona; null when the agent does not exist. */
  async update(input: GatewayAgentUpdateInput): Promise<GatewayAgentSummary | null> {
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
    return mapPersona(persona);
  }

  /** Gets a single persona by id; null when the agent does not exist. */
  async get(agentId: string): Promise<GatewayAgentSummary | null> {
    const id = normalizeOptional(agentId);
    if (!id) {
      return null;
    }

    await this.registry.initialize();
    if (!this.registry.hasPersona(id)) {
      return null;
    }

    const persona = this.registry.getPersona(id);
    return persona ? mapPersona(persona) : null;
  }

  /** Deletes a persona and reports the wire-shaped result. */
  async delete(agentId: string): Promise<{ ok: boolean; agentId: string }> {
    const id = normalizeOptional(agentId);
    if (!id) {
      throw new Error('agents.delete requires agentId.');
    }

    await this.registry.initialize();
    if (!this.registry.hasPersona(id)) {
      return { ok: false, agentId: id };
    }

    return { ok: await this.registry.deletePersona(id), agentId: id };
  }

  private async deriveUniqueId(name: string): Promise<string> {
    const base = sanitizePersonaId(name) || `agent-${Date.now().toString(36)}`;
    if (!this.registry.hasPersona(base)) {
      return base;
    }
    for (let suffix = 2; suffix < 100; suffix += 1) {
      const candidate = `${base}-${suffix}`;
      if (!this.registry.hasPersona(candidate)) {
        return candidate;
      }
    }
    throw new Error(`Could not derive a unique id for persona "${name}".`);
  }
}

let instance: GatewayAgentDirectoryService | null = null;

/** Process-wide directory: the registry is the file owner and keeps its cache. */
export function resolveGatewayAgentDirectory(): GatewayAgentDirectoryService {
  instance ??= new GatewayAgentDirectoryService(path.join(os.homedir(), '.zavorth', 'bots'));
  return instance;
}
