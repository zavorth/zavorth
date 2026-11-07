import type { MissionActionEnvelope } from './MissionActionEnvelope';

export type TurnParticipant = 'operator' | 'agent' | 'system' | 'runtime_monitor';

export interface ThoughtStreamBlock {
  readonly id: string;
  readonly thoughts: string;
  readonly durationMs?: number;
  readonly isStreaming?: boolean;
}

export interface MissionTurn {
  readonly turnId: string;
  readonly turnIndex: number;
  readonly participant: TurnParticipant;
  readonly content: string;
  readonly timestamp: number;
  readonly thoughts?: ThoughtStreamBlock;
  readonly actions: readonly MissionActionEnvelope[];
  readonly modelId?: string;
  readonly promptTokens?: number;
  readonly completionTokens?: number;
  readonly latencyMs?: number;
  readonly isStreaming?: boolean;
}

export function createOperatorTurn(content: string, turnIndex: number): MissionTurn {
  return {
    turnId: `trn_op_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`,
    turnIndex,
    participant: 'operator',
    content,
    timestamp: Date.now(),
    actions: [],
  };
}

export function createAgentTurn(
  turnIndex: number,
  options: {
    turnId?: string;
    content?: string;
    modelId?: string;
    thoughts?: ThoughtStreamBlock;
    actions?: readonly MissionActionEnvelope[];
    isStreaming?: boolean;
  } = {},
): MissionTurn {
  return {
    turnId: options.turnId ?? `trn_ag_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`,
    turnIndex,
    participant: 'agent',
    content: options.content ?? '',
    timestamp: Date.now(),
    modelId: options.modelId,
    thoughts: options.thoughts,
    actions: options.actions ?? [],
    isStreaming: options.isStreaming ?? false,
  };
}
