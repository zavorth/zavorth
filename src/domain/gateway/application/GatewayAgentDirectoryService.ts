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
import { sanitizePersonaId, PERSONA_ISOLATION_MODES, type Persona, type PersonaIsolationMode } from '../../execution/infrastructure/agent/roster/PersonaContract.js';
import { logger } from '../../../logger.js';

/** A persona as the control socket presents it. */
export type GatewayAgentSummary = {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly modelProfile: string | null;
  readonly isolationMode: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type GatewayAgentCreateInput = {
  readonly name: string;
  readonly modelProfile?: string | null;
  readonly role?: string | null;
  readonly isolationMode?: string | null;
};

export type GatewayAgentUpdateInput = {
  readonly agentId: string;
  readonly name?: string | null;
  readonly modelProfile?: string | null;
  readonly role?: string | null;
};

function normalizeOptional(value: string | null | undefined): string | null {
  const trimmed = String(value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Narrows the wire's isolation mode onto the contract's own vocabulary.
 *
 * The control socket sends the mode as a plain string, while the persona
 * registry speaks the union the contract declares. An unknown value is
 * refused with the contract's message instead of being quietly mapped to a
 * mode the operator did not ask for.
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
  };
}

export class GatewayAgentDirectoryService {
  private readonly registry: PersonaRegistryService;

  constructor(storageDir?: string) {
    this.registry = new PersonaRegistryService({ storageDir });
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
    const id = await this.deriveUniqueId(name);
    const persona = await this.registry.registerPersona({
      id,
      name,
      role: normalizeOptional(input.role) ?? name,
      systemPrompt: `You are ${name}. ${normalizeOptional(input.role) ?? ''}`.trim(),
      modelPreference: normalizeOptional(input.modelProfile),
      isolationMode: toIsolationMode(input.isolationMode),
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
    });
    return mapPersona(persona);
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
