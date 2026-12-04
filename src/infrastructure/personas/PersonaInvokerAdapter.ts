import type { PersonaInvoker, PersonaInvokeInput, PersonaInvokeResult } from '../../domain/personas/PersonaInvoker.js';
import type { PersonaRepository } from '../../domain/personas/PersonaRepository.js';
import type { PersonaTaskRunner } from '../../domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import { toLegacyPersona } from './LegacyPersonaAdapter.js';
import { PersonaNotFoundError } from '../../application/personas/PersonaService.js';

export interface PersonaInvokerAdapterOptions {
  readonly personas: PersonaRepository;
  readonly runner: PersonaTaskRunner;
}

export class PersonaInvokerAdapter implements PersonaInvoker {
  private readonly personas: PersonaRepository;
  private readonly runner: PersonaTaskRunner;

  public constructor(options: PersonaInvokerAdapterOptions) {
    this.personas = options.personas;
    this.runner = options.runner;
  }

  public async invoke(input: PersonaInvokeInput): Promise<PersonaInvokeResult> {
    const persona = await this.personas.get(input.personaId);
    if (!persona) throw new PersonaNotFoundError(input.personaId);
    if (!input.prompt.trim()) throw new Error('Invoke prompt is required.');
    const result = await this.runner.runPersonaTask({
      persona: toLegacyPersona(persona),
      prompt: input.prompt.trim(),
      sessionId: input.conversationId ?? null,
    });
    if (!result.ok) throw new Error(result.error || 'Persona execution failed.');
    return { personaId: persona.id, output: result.output, conversationId: input.conversationId ?? null };
  }
}
