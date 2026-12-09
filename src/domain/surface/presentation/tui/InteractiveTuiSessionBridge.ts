import { randomUUID } from 'node:crypto';

export type TuiTurnRole = 'user' | 'assistant' | 'system';

export interface TuiTurn {
  readonly id: string;
  readonly role: TuiTurnRole;
  readonly content: string;
  readonly timestamp: string;
}

export interface TuiCommandResult {
  readonly handled: boolean;
  readonly output: string;
  readonly shouldExit?: boolean;
}

export interface TuiSessionSnapshot {
  readonly sessionId: string;
  readonly model: string;
  readonly turns: readonly TuiTurn[];
  readonly startedAt: string;
}

export type TuiMessageDispatcher = (prompt: string, sessionId: string, model: string) => Promise<string>;

/**
 * Canonical interactive Terminal UI (TUI) session bridge speaking directly to the
 * unified Zavorth Gateway rather than a parallel Cockpit runtime.
 */
export class InteractiveTuiSessionBridge {
  public readonly sessionId: string;
  private model: string;
  private readonly turns: TuiTurn[] = [];
  private readonly startedAt: string;
  private readonly dispatch: TuiMessageDispatcher;

  constructor(options: {
    sessionId?: string;
    initialModel?: string;
    dispatch: TuiMessageDispatcher;
  }) {
    this.sessionId = options.sessionId ?? `tui_${randomUUID().slice(0, 10)}`;
    this.model = options.initialModel ?? 'auto';
    this.startedAt = new Date().toISOString();
    this.dispatch = options.dispatch;
  }

  public getSnapshot(): TuiSessionSnapshot {
    return {
      sessionId: this.sessionId,
      model: this.model,
      turns: [...this.turns],
      startedAt: this.startedAt,
    };
  }

  public handleSlashCommand(rawLine: string): TuiCommandResult {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('/')) {
      return { handled: false, output: '' };
    }
    const [cmd, ...rest] = trimmed.slice(1).split(/\s+/);
    const arg = rest.join(' ').trim();

    switch (cmd?.toLowerCase()) {
      case 'clear':
        this.turns.length = 0;
        return { handled: true, output: 'Conversation history cleared.' };
      case 'model':
        if (arg) {
          this.model = arg;
          return { handled: true, output: `Active TUI model switched to "${this.model}".` };
        }
        return { handled: true, output: `Current model: ${this.model}` };
      case 'status':
        return {
          handled: true,
          output: `Session ${this.sessionId} · model=${this.model} · turns=${this.turns.length}`,
        };
      case 'exit':
      case 'quit':
        return { handled: true, output: 'Closing TUI session.', shouldExit: true };
      default:
        return { handled: false, output: '' };
    }
  }

  public async submitInput(rawLine: string): Promise<TuiTurn> {
    const slash = this.handleSlashCommand(rawLine);
    if (slash.handled) {
      const sysTurn: TuiTurn = {
        id: `turn_${randomUUID().slice(0, 8)}`,
        role: 'system',
        content: slash.output,
        timestamp: new Date().toISOString(),
      };
      this.turns.push(sysTurn);
      return sysTurn;
    }

    const userTurn: TuiTurn = {
      id: `turn_${randomUUID().slice(0, 8)}`,
      role: 'user',
      content: rawLine,
      timestamp: new Date().toISOString(),
    };
    this.turns.push(userTurn);

    const reply = await this.dispatch(rawLine, this.sessionId, this.model);
    const assistantTurn: TuiTurn = {
      id: `turn_${randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: reply,
      timestamp: new Date().toISOString(),
    };
    this.turns.push(assistantTurn);
    return assistantTurn;
  }
}
