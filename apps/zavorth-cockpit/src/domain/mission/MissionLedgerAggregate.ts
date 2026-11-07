import { createMissionId, type MissionId } from './MissionId';
import type { MissionTurn, ThoughtStreamBlock } from './MissionTurn';
import type { MissionActionEnvelope } from './MissionActionEnvelope';

export interface MissionLedgerState {
  readonly missionId: MissionId;
  readonly title: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly turns: readonly MissionTurn[];
  readonly isStreaming: boolean;
  readonly activeModelId: string;
}

export class MissionLedgerAggregate {
  private _state: MissionLedgerState;

  constructor(initialState?: Partial<MissionLedgerState>) {
    const id = initialState?.missionId ?? createMissionId();
    this._state = {
      missionId: id,
      title: initialState?.title ?? 'New Sovereign Mission',
      createdAt: initialState?.createdAt ?? Date.now(),
      updatedAt: initialState?.updatedAt ?? Date.now(),
      turns: initialState?.turns ?? [],
      isStreaming: initialState?.isStreaming ?? false,
      activeModelId: initialState?.activeModelId ?? 'gemini-2.5-pro',
    };
  }

  public get state(): MissionLedgerState {
    return this._state;
  }

  public get missionId(): MissionId {
    return this._state.missionId;
  }

  public get turns(): readonly MissionTurn[] {
    return this._state.turns;
  }

  public get isStreaming(): boolean {
    return this._state.isStreaming;
  }

  public setTitle(newTitle: string): void {
    if (!newTitle.trim()) return;
    this._state = {
      ...this._state,
      title: newTitle.trim(),
      updatedAt: Date.now(),
    };
  }

  public setStreaming(streaming: boolean): void {
    this._state = {
      ...this._state,
      isStreaming: streaming,
      updatedAt: Date.now(),
    };
  }

  public setActiveModel(modelId: string): void {
    if (!modelId.trim()) return;
    this._state = {
      ...this._state,
      activeModelId: modelId.trim(),
      updatedAt: Date.now(),
    };
  }

  public appendTurn(turn: MissionTurn): void {
    this._state = {
      ...this._state,
      turns: [...this._state.turns, turn],
      updatedAt: Date.now(),
    };
  }

  public updateStreamingTurnContent(chunk: string): void {
    const turns = [...this._state.turns];
    if (turns.length === 0) return;
    const lastIndex = turns.length - 1;
    const lastTurn = turns[lastIndex];
    if (lastTurn.participant !== 'agent') return;

    turns[lastIndex] = {
      ...lastTurn,
      content: lastTurn.content + chunk,
      isStreaming: true,
    };

    this._state = {
      ...this._state,
      turns,
      isStreaming: true,
      updatedAt: Date.now(),
    };
  }

  public updateStreamingThoughts(thoughts: string, durationMs?: number): void {
    const turns = [...this._state.turns];
    if (turns.length === 0) return;
    const lastIndex = turns.length - 1;
    const lastTurn = turns[lastIndex];
    if (lastTurn.participant !== 'agent') return;

    const block: ThoughtStreamBlock = {
      id: lastTurn.thoughts?.id ?? `th_${Date.now().toString(36)}`,
      thoughts: (lastTurn.thoughts?.thoughts ?? '') + thoughts,
      durationMs,
      isStreaming: true,
    };

    turns[lastIndex] = {
      ...lastTurn,
      thoughts: block,
    };

    this._state = {
      ...this._state,
      turns,
      updatedAt: Date.now(),
    };
  }

  public attachActionToCurrentTurn(action: MissionActionEnvelope): void {
    const turns = [...this._state.turns];
    if (turns.length === 0) return;
    const lastIndex = turns.length - 1;
    const lastTurn = turns[lastIndex];
    if (lastTurn.participant !== 'agent') return;

    turns[lastIndex] = {
      ...lastTurn,
      actions: [...lastTurn.actions, action],
    };

    this._state = {
      ...this._state,
      turns,
      updatedAt: Date.now(),
    };
  }

  public finalizeStreaming(): void {
    const turns = this._state.turns.map((turn, index) => {
      if (index === this._state.turns.length - 1 && turn.participant === 'agent') {
        return {
          ...turn,
          isStreaming: false,
          thoughts: turn.thoughts ? { ...turn.thoughts, isStreaming: false } : undefined,
        };
      }
      return turn;
    });

    this._state = {
      ...this._state,
      turns,
      isStreaming: false,
      updatedAt: Date.now(),
    };
  }
}
