import type { PersonaService } from './PersonaService.js';
import type { PersonaInvoker } from '../../domain/personas/PersonaInvoker.js';

export interface PersonaPipelineStageItem {
  readonly personaId: string;
  readonly stagePrompt?: string;
}

export interface PersonaPipelineInput {
  readonly chain: readonly (string | PersonaPipelineStageItem)[];
  readonly initialPrompt?: string;
  readonly conversationId?: string | null;
}

export interface PersonaPipelineReceipt {
  readonly stage: number;
  readonly personaId: string;
  readonly output: string;
}

export interface PersonaPipelineResult {
  readonly ok: boolean;
  readonly finalOutput: string;
  readonly chain: readonly string[];
  readonly receipts: readonly PersonaPipelineReceipt[];
  readonly error?: string;
}

export interface PersonaPipelineServiceOptions {
  readonly personas: PersonaService;
  readonly invoker: PersonaInvoker;
}

export class PersonaPipelineService {
  private readonly personas: PersonaService;
  private readonly invoker: PersonaInvoker;

  public constructor(options: PersonaPipelineServiceOptions) {
    this.personas = options.personas;
    this.invoker = options.invoker;
  }

  public async execute(input: PersonaPipelineInput): Promise<PersonaPipelineResult> {
    const stages = normalizeChain(input.chain);
    if (stages.length < 2) {
      return { ok: false, finalOutput: '', chain: [], receipts: [], error: 'Pipeline requires at least 2 persona stages.' };
    }
    for (const stage of stages) {
      await this.personas.describe(stage.personaId);
    }
    let current = input.initialPrompt?.trim() || stages[0]?.stagePrompt?.trim() || 'Execute pipeline sequence';
    const receipts: PersonaPipelineReceipt[] = [];
    for (let index = 0; index < stages.length; index += 1) {
      const stage = stages[index];
      if (!stage) continue;
      const prompt = index === 0 ? (stage.stagePrompt || current) : (stage.stagePrompt ? `${stage.stagePrompt}\n\nContext from @${stages[index - 1]?.personaId}:\n${current}` : current);
      try {
        const result = await this.invoker.invoke({ personaId: stage.personaId, prompt, conversationId: input.conversationId ?? null });
        receipts.push({ stage: index + 1, personaId: stage.personaId, output: result.output });
        current = result.output;
      } catch (error: unknown) {
        return { ok: false, finalOutput: current, chain: stages.map((item) => item.personaId), receipts, error: error instanceof Error ? error.message : String(error) };
      }
    }
    return { ok: true, finalOutput: current, chain: stages.map((item) => item.personaId), receipts };
  }
}

function normalizeChain(chain: readonly (string | PersonaPipelineStageItem)[]): PersonaPipelineStageItem[] {
  return chain.map((entry) => {
    if (typeof entry === 'string') return { personaId: entry.replace(/^@+/, '').trim(), stagePrompt: '' };
    return { personaId: String(entry.personaId).replace(/^@+/, '').trim(), stagePrompt: String(entry.stagePrompt || '').trim() };
  });
}
