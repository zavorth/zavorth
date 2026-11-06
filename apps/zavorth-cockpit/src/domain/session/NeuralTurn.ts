import { ActionEnvelope } from './ActionEnvelope';
import { ThoughtStream } from './ThoughtStream';

export type TurnOrigin = 'user' | 'agent' | 'system';

export class NeuralTurn {
  public constructor(
    public readonly turnId: string,
    public readonly origin: TurnOrigin,
    public readonly content: string,
    public readonly createdAt: string,
    public readonly thoughts: ThoughtStream,
    public readonly actions: ReadonlyArray<ActionEnvelope>,
    public readonly metadata: Readonly<Record<string, unknown>> = {},
  ) {}

  public static createUser(turnId: string, content: string): NeuralTurn {
    return new NeuralTurn(
      turnId,
      'user',
      content,
      new Date().toISOString(),
      ThoughtStream.empty(),
      [],
    );
  }

  public static createAgentStreaming(turnId: string): NeuralTurn {
    return new NeuralTurn(
      turnId,
      'agent',
      '',
      new Date().toISOString(),
      ThoughtStream.empty().withPhase('deliberating', true),
      [],
    );
  }

  public withUpdatedContent(content: string): NeuralTurn {
    return new NeuralTurn(
      this.turnId,
      this.origin,
      content,
      this.createdAt,
      this.thoughts,
      this.actions,
      this.metadata,
    );
  }

  public withThoughts(thoughts: ThoughtStream): NeuralTurn {
    return new NeuralTurn(
      this.turnId,
      this.origin,
      this.content,
      this.createdAt,
      thoughts,
      this.actions,
      this.metadata,
    );
  }

  public withActions(actions: ReadonlyArray<ActionEnvelope>): NeuralTurn {
    return new NeuralTurn(
      this.turnId,
      this.origin,
      this.content,
      this.createdAt,
      this.thoughts,
      actions,
      this.metadata,
    );
  }
}
