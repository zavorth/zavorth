import type { PersonaService } from './PersonaService.js';

export interface TheaDelegateResult {
  readonly personaId: string;
  readonly output: string;
  readonly conversationId: string | null;
}

export interface TheaServiceOptions {
  readonly personas: PersonaService;
}

export class TheaService {
  private readonly personas: PersonaService;

  public constructor(options: TheaServiceOptions) {
    this.personas = options.personas;
  }

  public async rosterContext(): Promise<string> {
    const roster = await this.personas.roster();
    if (roster.length === 0) return 'No personas are currently registered.';
    return roster.map((entry) => `@${entry.personaId} (${entry.displayName}) — ${entry.vocation}`).join('\n');
  }

  public async delegate(personaId: string, prompt: string, conversationId?: string | null): Promise<TheaDelegateResult> {
    const text = prompt.trim();
    if (!text) throw new Error('Thea delegation prompt is required.');
    const persona = await this.personas.describe(personaId);
    return this.personas.invokePersona(persona.id, text, conversationId ?? null);
  }
}
