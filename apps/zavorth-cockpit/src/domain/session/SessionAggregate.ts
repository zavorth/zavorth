import { NeuralTurn } from './NeuralTurn';

export type SessionExecutionMode = 'chat' | 'fast' | 'safe';

export type SessionReasoningEffort = 'low' | 'normal' | 'deep' | 'ultra';

export type SessionProfile = 'personal' | 'work';

export class SessionAggregate {
  public constructor(
    public readonly sessionId: string,
    public readonly title: string,
    public readonly mode: SessionExecutionMode,
    public readonly effort: SessionReasoningEffort,
    public readonly profile: SessionProfile,
    public readonly createdAt: string,
    public readonly updatedAt: string,
    public readonly turns: ReadonlyArray<NeuralTurn>,
    public readonly isStreaming: boolean = false,
  ) {}

  public static createNew(
    sessionId: string,
    mode: SessionExecutionMode = 'chat',
    effort: SessionReasoningEffort = 'normal',
    profile: SessionProfile = 'personal',
  ): SessionAggregate {
    const now = new Date().toISOString();
    return new SessionAggregate(
      sessionId,
      'New Neural Session',
      mode,
      effort,
      profile,
      now,
      now,
      [],
      false,
    );
  }

  public appendTurn(turn: NeuralTurn): SessionAggregate {
    return new SessionAggregate(
      this.sessionId,
      this.title,
      this.mode,
      this.effort,
      this.profile,
      this.createdAt,
      new Date().toISOString(),
      [...this.turns, turn],
      this.isStreaming,
    );
  }

  public updateLastTurn(updater: (turn: NeuralTurn) => NeuralTurn): SessionAggregate {
    if (this.turns.length === 0) {
      return this;
    }
    const lastIndex = this.turns.length - 1;
    const updated = updater(this.turns[lastIndex]);
    const nextTurns = [...this.turns];
    nextTurns[lastIndex] = updated;

    return new SessionAggregate(
      this.sessionId,
      this.title,
      this.mode,
      this.effort,
      this.profile,
      this.createdAt,
      new Date().toISOString(),
      nextTurns,
      this.isStreaming,
    );
  }

  public withStreaming(isStreaming: boolean): SessionAggregate {
    return new SessionAggregate(
      this.sessionId,
      this.title,
      this.mode,
      this.effort,
      this.profile,
      this.createdAt,
      new Date().toISOString(),
      this.turns,
      isStreaming,
    );
  }

  public withSettings(
    mode?: SessionExecutionMode,
    effort?: SessionReasoningEffort,
    profile?: SessionProfile,
  ): SessionAggregate {
    return new SessionAggregate(
      this.sessionId,
      this.title,
      mode ?? this.mode,
      effort ?? this.effort,
      profile ?? this.profile,
      this.createdAt,
      new Date().toISOString(),
      this.turns,
      this.isStreaming,
    );
  }
}
