import type { PersonaService } from './PersonaService.js';
import type { CreatePersonaInput } from '../../domain/personas/Persona.js';
import {
  exportPersona,
  forkToCreateInput,
  importedToCreateInput,
  parsePersonaExport,
  serializePersonaExport,
  slugifyForgeId,
  type PersonaExportPayload,
} from '../../domain/personas/Forge.js';
import { legacyCreateToCanonical } from '../../infrastructure/personas/LegacyPersonaAdapter.js';
import { DynamicPersonaCompilerService } from '../../domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';

export interface ForgeProposeInput {
  readonly intent: string;
  readonly forkFromId?: string | null;
}

export interface ForgeServiceOptions {
  readonly personas: PersonaService;
  readonly compiler: DynamicPersonaCompilerService;
}

export class ForgeService {
  private readonly personas: PersonaService;
  private readonly compiler: DynamicPersonaCompilerService;

  public constructor(options: ForgeServiceOptions) {
    this.personas = options.personas;
    this.compiler = options.compiler;
  }

  public async propose(input: ForgeProposeInput): Promise<CreatePersonaInput> {
    const intent = input.intent.trim();
    if (!intent) throw new Error('Forge intent is required.');
    const forkFromId = input.forkFromId?.trim();
    if (forkFromId) {
      const source = await this.personas.describe(forkFromId);
      return forkToCreateInput(source, slugifyForgeId(intent));
    }
    const legacy = await this.compiler.compileWithLlm({ userIntent: intent });
    return legacyCreateToCanonical(legacy);
  }

  public async exportPersona(personaId: string): Promise<{ payload: PersonaExportPayload; json: string }> {
    const persona = await this.personas.describe(personaId);
    const payload = exportPersona(persona);
    return { payload, json: serializePersonaExport(payload) };
  }

  public async importPersona(json: string, overrides?: { id?: string }): Promise<import('../../domain/personas/Persona.js').Persona> {
    const payload = parsePersonaExport(json);
    return this.personas.bringIntoBeing(importedToCreateInput(payload, overrides));
  }
}
