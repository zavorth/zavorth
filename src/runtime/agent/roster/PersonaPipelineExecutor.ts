import { randomUUID } from 'node:crypto';
import type { PersonaRegistryService } from './PersonaRegistryService.js';
import type { PersonaTaskRunner } from './PersonaTaskRunnerContract.js';
import { sanitizePersonaId } from './PersonaContract.js';

export interface PersonaRunReceipt {
  receiptId: string;
  stageIndex: number;
  personaId: string;
  personaName: string;
  status: 'completed' | 'failed';
  inputPrompt: string;
  output: string;
  durationMs: number;
  error?: string | null;
  timestamp: string;
}

export interface PersonaPipelineExecutionResult {
  ok: boolean;
  finalOutput: string;
  chain: string[];
  receipts: PersonaRunReceipt[];
  error?: string | null;
}

export interface PersonaPipelineStageItem {
  personaId: string;
  stagePrompt?: string;
}

export interface PersonaPipelineInput {
  chain: Array<string | PersonaPipelineStageItem>;
  initialPrompt?: string;
  sessionId?: string | null;
}

/**
 * Executes a sequential multi-persona pipeline chain (C1).
 * Calls the existing PersonaTaskRunner for each stage, feeding the output
 * of stage N into the prompt of stage N+1 and emitting chained PersonaRunReceipts.
 * Fails closed immediately if any stage fails.
 */
export class PersonaPipelineExecutor {
  constructor(
    private readonly personaRegistry: PersonaRegistryService,
    private readonly personaRunner: PersonaTaskRunner,
  ) {}

  public async executePipeline(
    input: PersonaPipelineInput,
  ): Promise<PersonaPipelineExecutionResult> {
    const rawChain = Array.isArray(input.chain) ? input.chain : [];
    if (rawChain.length < 2) {
      return {
        ok: false,
        finalOutput: '',
        chain: [],
        receipts: [],
        error: 'Pipeline requires at least 2 persona stages in chain.',
      };
    }

    const normalizedStages: PersonaPipelineStageItem[] = rawChain.map((entry) => {
      if (typeof entry === 'string') {
        return { personaId: entry.trim(), stagePrompt: '' };
      }
      return {
        personaId: String(entry?.personaId || '').trim(),
        stagePrompt: String(entry?.stagePrompt || '').trim(),
      };
    });

    let initialPrompt = String(input.initialPrompt || '').trim();
    if (!initialPrompt) {
      initialPrompt =
        normalizedStages[0]?.stagePrompt ||
        normalizedStages.find((s) => Boolean(s.stagePrompt))?.stagePrompt ||
        'Execute pipeline sequence';
    }

    // Pre-validate all personas in chain exist before execution starts
    const resolvedPersonas = [];
    for (const stage of normalizedStages) {
      const cleanId = sanitizePersonaId(stage.personaId.replace(/^@+/, ''));
      const persona = this.personaRegistry.getPersona(cleanId);
      if (!persona) {
        return {
          ok: false,
          finalOutput: '',
          chain: normalizedStages.map((s) => s.personaId),
          receipts: [],
          error: `Persona '@${cleanId}' not found in registry.`,
        };
      }
      resolvedPersonas.push({ persona, stagePrompt: stage.stagePrompt });
    }

    const receipts: PersonaRunReceipt[] = [];
    let currentPayload = initialPrompt || resolvedPersonas[0]?.stagePrompt || '';

    for (let i = 0; i < resolvedPersonas.length; i++) {
      const { persona, stagePrompt } = resolvedPersonas[i]!;
      const promptForStage = i === 0
        ? (stagePrompt || initialPrompt)
        : stagePrompt
          ? `${stagePrompt}\n\nContext from @${resolvedPersonas[i - 1]?.persona.id || 'previous stage'}:\n${currentPayload}`
          : currentPayload;

      const startTime = Date.now();
      const result = await this.personaRunner.runPersonaTask({
        persona,
        prompt: promptForStage,
        sessionId: input.sessionId ?? null,
      });

      const durationMs = Date.now() - startTime;
      const receipt: PersonaRunReceipt = {
        receiptId: `receipt-stage-${i + 1}-${randomUUID().slice(0, 8)}`,
        stageIndex: i + 1,
        personaId: persona.id,
        personaName: persona.name,
        status: result.ok ? 'completed' : 'failed',
        inputPrompt: promptForStage,
        output: result.output,
        durationMs,
        error: result.error ?? null,
        timestamp: new Date().toISOString(),
      };
      receipts.push(receipt);

      if (!result.ok) {
        return {
          ok: false,
          finalOutput: result.output,
          chain: resolvedPersonas.map((p) => p.persona.id),
          receipts,
          error: `Pipeline stage ${i + 1} (@${persona.id}) failed: ${result.error || 'Unknown execution error'}`,
        };
      }

      currentPayload = result.output;
    }

    return {
      ok: true,
      finalOutput: currentPayload,
      chain: resolvedPersonas.map((p) => p.persona.id),
      receipts,
    };
  }
}
