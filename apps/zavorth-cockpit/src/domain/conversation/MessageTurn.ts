export type TurnRole = 'user' | 'assistant' | 'system';
export type TurnStatus = 'idle' | 'streaming' | 'completed' | 'error';

export interface TurnReaction {
  readonly emoji: string;
  readonly count: number;
  readonly users: readonly string[];
}

export interface ToolExecutionDetail {
  readonly toolName: string;
  readonly status: 'running' | 'completed' | 'failed';
  readonly durationMs: number;
  readonly summary: string;
  readonly rawDetails?: string;
}

export interface MessageTurnProps {
  readonly id: string;
  readonly role: TurnRole;
  readonly content: string;
  readonly timestamp: number;
  readonly status: TurnStatus;
  readonly modeBadge?: string;
  readonly errorMessage?: string;
  readonly requiresAccountConfig?: boolean;
  readonly toolExecutions?: readonly ToolExecutionDetail[];
  readonly reactions?: readonly TurnReaction[];
  readonly senderLabel?: string;
}

export class MessageTurn {
  public readonly id: string;
  public readonly role: TurnRole;
  public readonly content: string;
  public readonly timestamp: number;
  public readonly status: TurnStatus;
  public readonly modeBadge?: string;
  public readonly errorMessage?: string;
  public readonly requiresAccountConfig?: boolean;
  public readonly toolExecutions: readonly ToolExecutionDetail[];
  public readonly reactions: readonly TurnReaction[];
  public readonly senderLabel?: string;

  public constructor(props: MessageTurnProps) {
    this.id = props.id;
    this.role = props.role;
    this.content = props.content;
    this.timestamp = props.timestamp;
    this.status = props.status;
    this.modeBadge = props.modeBadge;
    this.errorMessage = props.errorMessage;
    this.requiresAccountConfig = props.requiresAccountConfig;
    this.toolExecutions = props.toolExecutions ?? [];
    this.reactions = props.reactions ?? [];
    this.senderLabel = props.senderLabel;
  }

  public withUpdatedContent(newContent: string, status: TurnStatus = 'streaming'): MessageTurn {
    return new MessageTurn({
      ...this,
      content: newContent,
      status,
    });
  }

  public withError(message: string, requiresConfig = false): MessageTurn {
    return new MessageTurn({
      ...this,
      status: 'error',
      errorMessage: message,
      requiresAccountConfig: requiresConfig,
    });
  }
}
