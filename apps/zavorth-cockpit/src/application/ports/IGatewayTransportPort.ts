import { ActionEnvelope } from '@domain/session/ActionEnvelope';
import { ThoughtPhase } from '@domain/session/ThoughtStream';
import { NodeHealth } from '@domain/telemetry/NodeHealth';
import { TokenAccounting } from '@domain/telemetry/TokenAccounting';
import { ApprovalRequest } from '@domain/governance/ApprovalRequest';

export interface TurnStreamCallbacks {
  readonly onThoughtToken?: (token: string, phase: ThoughtPhase) => void;
  readonly onContentToken?: (token: string) => void;
  readonly onActionDispatched?: (action: ActionEnvelope) => void;
  readonly onComplete?: (content: string, receiptId?: string) => void;
  readonly onError?: (error: Error) => void;
}

export interface IGatewayTransportPort {
  streamTurn(
    sessionId: string,
    prompt: string,
    mode: string,
    effort: string,
    callbacks: TurnStreamCallbacks,
  ): Promise<void>;

  fetchPendingApprovals(): Promise<ReadonlyArray<ApprovalRequest>>;

  submitApprovalDecision(
    requestId: string,
    decision: 'granted' | 'denied',
    reason?: string,
  ): Promise<{ readonly success: boolean; readonly signature?: string }>;

  fetchTelemetry(): Promise<{
    readonly localNode: NodeHealth;
    readonly remoteNodes: ReadonlyArray<NodeHealth>;
    readonly tokens: TokenAccounting;
  }>;
}
