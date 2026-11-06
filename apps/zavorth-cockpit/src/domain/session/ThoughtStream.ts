export type ThoughtPhase = 'deliberating' | 'observing' | 'synthesizing' | 'idle';

export interface ThoughtStep {
  readonly stepIndex: number;
  readonly content: string;
  readonly timestamp: string;
  readonly durationMs?: number;
}

export class ThoughtStream {
  public constructor(
    public readonly phase: ThoughtPhase,
    public readonly steps: ReadonlyArray<ThoughtStep>,
    public readonly isStreaming: boolean,
  ) {}

  public static empty(): ThoughtStream {
    return new ThoughtStream('idle', [], false);
  }

  public appendStep(content: string, stepIndex: number): ThoughtStream {
    const step: ThoughtStep = {
      stepIndex,
      content,
      timestamp: new Date().toISOString(),
    };
    return new ThoughtStream(this.phase, [...this.steps, step], this.isStreaming);
  }

  public withPhase(phase: ThoughtPhase, isStreaming: boolean): ThoughtStream {
    return new ThoughtStream(phase, this.steps, isStreaming);
  }
}
