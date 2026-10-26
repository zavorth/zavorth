/**
 * Final synthesis for Zavorth Ensemble official swarms.
 *
 * Builds the deterministic markdown synthesis from role results, then — when
 * an LLM runtime is available — asks it for the concise final report with a
 * fail-closed deterministic fallback that still records the failure on the
 * replay ledger.
 */

import type { SwarmSnapshot, SwarmTaskResult } from '../infrastructure/sessions/v2/SwarmOrchestrator.js';
import type { LlmRuntimeService } from '../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type {
  LlmRuntimeChatOptions,
  ZavorthEnsembleOfficialState,
  ZavorthEnsembleReplayEvent,
} from './ZavorthEnsembleTypes.js';

export interface OfficialSynthesisInput {
  state: ZavorthEnsembleOfficialState;
  results: SwarmTaskResult[];
  status: SwarmSnapshot['status'];
  llmRuntime: Pick<LlmRuntimeService, 'chat'> | null;
  /** Replay-ledger hook owned by the service facade. */
  pushReplay: (
    type: ZavorthEnsembleReplayEvent['type'],
    summary: string,
    payload: Record<string, unknown>,
  ) => void;
}

export async function synthesizeOfficialOutput(input: OfficialSynthesisInput): Promise<string> {
  const { state, results, status, llmRuntime, pushReplay } = input;
  const lines = [
    '# Zavorth Ensemble Official Synthesis',
    '',
    `Status: ${status}`,
    `Objective: ${state.objective}`,
    `Roles: ${results.length}/${state.roles.length}`,
    `Batches: ${state.batches.filter((batch) => batch.status === 'completed').length}/${state.batches.length}`,
    `Max concurrency: ${state.maxConcurrency}`,
    '',
    '## Role results',
  ];
  for (const result of results) {
    const text = result.output.join('').trim();
    lines.push('', `### ${result.label} (${result.status})`, text ? text.slice(0, 4000) : 'No output captured.');
  }
  lines.push(
    '',
    '## Operational notes',
    `Replay events: ${state.replay.length}`,
    `Isolation: ${state.isolationMode}`,
    'Mutation remains governed by Zavorth approvals and receipts.',
  );
  const deterministic = lines.join('\n');

  if (!llmRuntime) {
    return deterministic;
  }

  try {
    const response = await llmRuntime.chat(
      [
        {
          role: 'user',
          content: [
            'You are Zavorth Ensemble final synthesizer.',
            'Create a concise, accurate final report from the role outputs below.',
            'Preserve blockers, failed roles, metrics and next safe steps.',
            'Do not expose chain-of-thought or raw secrets.',
            '',
            deterministic,
          ].join('\n'),
        },
      ],
      [],
      {
        allowFallback: true,
        telemetry: {
          surface: 'zavorth-ensemble-official',
          runId: state.swarmId,
          traceId: state.swarmId,
        },
      } satisfies LlmRuntimeChatOptions,
    );
    return response.content?.trim() || deterministic;
  } catch (error: unknown) {
    pushReplay('swarm.failed', 'LLM synthesis failed; deterministic synthesis was used.', {
      error: getErrorMessage(error).slice(0, 240),
    });
    state.synthesisMode = 'deterministic';
    return deterministic;
  }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return String(error || 'unknown');
}
