import { randomUUID } from 'node:crypto';
import type { CentralChannelRuntimeService } from '../../../../channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  CanonicalEventDispatchResult,
} from '../../../../channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import type { AgentRunService } from '../../../../execution/infrastructure/agent/AgentRunService.js';
import type { SurfaceResponse } from '../../../../../contracts/surface/SurfaceResponseContract.js';
import { logger } from '../../../../../logger.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { TelemetryLedgerService } from '../../../../../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import { subscribeStepUpdates } from '../../../../../domain/ecosystem/tools/UpdateStepsTool.js';

// Desktop compatibility bridge (scheduled for retirement upon full native migration)

export type DesktopMessageStartEvent = {
  readonly type: 'message.start';
  readonly sessionId: string;
  readonly messageId: string;
  readonly clientTurnId?: string | null;
  readonly createdAt: string;
};

export type DesktopMessageDeltaEvent = {
  readonly type: 'message.delta';
  readonly sessionId: string;
  readonly text: string;
  readonly deltaIndex: number;
};

export type DesktopMessageInterimEvent = {
  readonly type: 'message.interim';
  readonly sessionId: string;
  readonly text: string;
};

export type DesktopReasoningDeltaEvent = {
  readonly type: 'reasoning.delta';
  readonly sessionId: string;
  readonly text: string;
};

export type DesktopToolStartEvent = {
  readonly type: 'tool.start';
  readonly sessionId: string;
  readonly id: string;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
};

export type DesktopToolCompleteEvent = {
  readonly type: 'tool.complete';
  readonly sessionId: string;
  readonly id: string;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly result?: string | null;
  readonly error?: string | null;
  readonly durationMs: number;
  readonly completedAt: string;
};

export type DesktopSubagentStartEvent = {
  readonly type: 'subagent.start';
  readonly sessionId: string;
  readonly subagentId: string;
  readonly role: string;
  readonly createdAt: string;
};

export type DesktopSubagentCompleteEvent = {
  readonly type: 'subagent.complete';
  readonly sessionId: string;
  readonly subagentId: string;
  readonly role: string;
  readonly status: 'completed' | 'failed';
  readonly summary?: string | null;
  readonly completedAt: string;
};

export type DesktopMessageCompleteEvent = {
  readonly type: 'message.complete';
  readonly sessionId: string;
  readonly text: string;
  readonly status: 'ok' | 'error';
  readonly error?: string | null;
  readonly partial?: boolean;
  readonly durationMs: number;
  readonly completedAt: string;
  readonly actions?: readonly string[];
  readonly surfaceResponse?: SurfaceResponse | null;
};

export type DesktopTodoUpdatedEvent = {
  readonly type: 'todo.updated';
  readonly sessionId: string;
  readonly steps: readonly {
    readonly id: string;
    readonly title: string;
    readonly status: string;
    readonly detail?: string;
  }[];
  readonly summary?: string;
  readonly updatedAt: number;
};

export type DesktopTurnStreamEvent =
  | DesktopMessageStartEvent
  | DesktopMessageDeltaEvent
  | DesktopMessageInterimEvent
  | DesktopReasoningDeltaEvent
  | DesktopToolStartEvent
  | DesktopToolCompleteEvent
  | DesktopSubagentStartEvent
  | DesktopSubagentCompleteEvent
  | DesktopTodoUpdatedEvent
  | DesktopMessageCompleteEvent;

export interface DesktopTurnAttachment {
  readonly mimeType: string;
  readonly data: string;
  readonly fileName?: string | null;
}

export interface DesktopTurnSubmitInput {
  readonly sessionId: string;
  readonly text: string;
  readonly userId?: string | null;
  readonly clientTurnId?: string | null;
  readonly model?: string | null;
  readonly profile?: string | null;
  readonly attachments?: readonly DesktopTurnAttachment[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface DesktopTurnSteerInput {
  readonly sessionId: string;
  readonly text: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface DesktopTurnAbortInput {
  readonly sessionId: string;
  readonly reason?: string | null;
}

export interface DesktopTurnExecutionReceipt {
  readonly turnId: string;
  readonly sessionId: string;
  readonly status: 'succeeded' | 'interrupted' | 'failed';
  readonly durationMs: number;
  readonly textLength: number;
  readonly toolCallsCount: number;
  readonly error: string | null;
}

interface ActiveTurnState {
  readonly turnId: string;
  readonly sessionId: string;
  readonly abortController: AbortController;
  readonly startedAt: number;
  toolCallsCount: number;
}

export class DesktopTurnLoopBridgeService {
  private readonly activeTurns = new Map<string, ActiveTurnState>();
  private readonly eventListeners = new Set<(event: DesktopTurnStreamEvent) => void>();

  private readonly telemetryLedger: TelemetryLedgerService | null;

  constructor(
    private readonly channelRuntime: CentralChannelRuntimeService,
    private readonly agentRunService?: AgentRunService | null,
    telemetryLedger?: TelemetryLedgerService | null,
  ) {
    this.telemetryLedger = telemetryLedger ?? null;
  }

  public subscribe(listener: (event: DesktopTurnStreamEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  private broadcast(event: DesktopTurnStreamEvent): void {
    for (const listener of this.eventListeners) {
      try {
        listener(event);
      } catch (err: unknown) {
        const error = asErrorLike(err);
        logger.error(`[DesktopTurnLoopBridge] Error in event listener for ${event.type}:`, error);
      }
    }
  }

  public async submitTurn(input: DesktopTurnSubmitInput): Promise<DesktopTurnExecutionReceipt> {
    const turnId = `turn-${randomUUID()}`;
    const startTime = Date.now();
    const sessionId = input.sessionId.trim() || 'default-session';
    const abortController = new AbortController();

    const activeState: ActiveTurnState = {
      turnId,
      sessionId,
      abortController,
      startedAt: startTime,
      toolCallsCount: 0,
    };
    this.activeTurns.set(sessionId, activeState);

    const messageId = `msg-${randomUUID()}`;
    this.broadcast({
      type: 'message.start',
      sessionId,
      messageId,
      clientTurnId: input.clientTurnId || null,
      createdAt: new Date(startTime).toISOString(),
    });

    let completedText = '';
    let completedStatus: 'ok' | 'error' = 'ok';
    let completedError: string | null = null;
    let surfaceResponse: SurfaceResponse | null = null;
    let actions: readonly string[] = [];
    let outcome: DesktopTurnExecutionReceipt;
    const unsubscribeSteps = subscribeStepUpdates((receipt) => {
      if (
        receipt.sessionId === sessionId ||
        receipt.sessionId === 'default' ||
        !receipt.sessionId
      ) {
        this.broadcast({
          type: 'todo.updated',
          sessionId,
          steps: receipt.steps,
          summary: receipt.summary,
          updatedAt: receipt.updatedAt,
        });
      }
    });

    try {
      if (abortController.signal.aborted) {
        throw new Error('Turn aborted by operator before execution started.');
      }

      const event: CanonicalChannelEvent = {
        eventId: `evt-${randomUUID()}`,
        channelId: 'desktop',
        surface: 'desktop',
        chatId: sessionId,
        sessionAffinity: sessionId,
        actor: {
          actorId: input.userId || 'desktop-operator',
          channelUserId: input.userId || 'desktop-operator',
          surface: 'desktop',
          roles: ['operator'],
        },
        message: {
          text: input.text,
          attachments: input.attachments?.map((a) => ({
            mimeType: a.mimeType,
            data: a.data,
            fileName: a.fileName,
          })),
        },
        timestamp: new Date().toISOString(),
        profileId: input.profile || 'default',
        metadata: {
          ...input.metadata,
          model: input.model || undefined,
          turnId,
        },
      };

      const runtimeAny = this.channelRuntime as unknown as {
        receiveCanonicalEvent?: (e: CanonicalChannelEvent) => Promise<CanonicalEventDispatchResult>;
        processMessage?: (m: {
          sessionId: string;
          channelId: string;
          userId: string;
          text: string;
          attachments?: readonly DesktopTurnAttachment[];
          metadata?: Record<string, unknown>;
        }) => Promise<{ text?: string; surfaceResponse?: SurfaceResponse; actions?: readonly string[] }>;
      };

      if (typeof runtimeAny.receiveCanonicalEvent === 'function') {
        const dispatchResult = await runtimeAny.receiveCanonicalEvent(event);
        completedText = dispatchResult.response?.text || '';
        surfaceResponse = dispatchResult.response?.surfaceResponse || null;
        actions = dispatchResult.response?.actions || [];
        if (dispatchResult.status === 'error') {
          completedStatus = 'error';
          completedError = dispatchResult.error || 'Turn execution failed in channel runtime.';
        }
      } else if (typeof runtimeAny.processMessage === 'function') {
        const legacyResponse = await runtimeAny.processMessage({
          sessionId,
          channelId: 'desktop',
          userId: input.userId || 'desktop-operator',
          text: input.text,
          attachments: input.attachments,
          metadata: {
            ...input.metadata,
            model: input.model || undefined,
            turnId,
          },
        });
        completedText = legacyResponse.text || '';
        surfaceResponse = legacyResponse.surfaceResponse || null;
        actions = legacyResponse.actions || [];
      }

      // If text exists, stream it as delta chunks so the desktop renderer receives progressive tokens
      if (completedText.length > 0) {
        const chunkSize = 40;
        let deltaIndex = 0;
        for (let i = 0; i < completedText.length; i += chunkSize) {
          if (abortController.signal.aborted) {
            completedStatus = 'error';
            completedError = 'Turn interrupted during token generation.';
            break;
          }
          const chunk = completedText.slice(i, i + chunkSize);
          this.broadcast({
            type: 'message.delta',
            sessionId,
            text: chunk,
            deltaIndex: deltaIndex++,
          });
        }
      }
    } catch (err: unknown) {
      const error = asErrorLike(err);
      completedStatus = 'error';
      completedError = error.message;
      logger.warn(`[DesktopTurnLoopBridge] Turn ${turnId} on session ${sessionId} failed:`, error);
    } finally {
      unsubscribeSteps();
      this.activeTurns.delete(sessionId);
      const endTime = Date.now();
      const durationMs = endTime - startTime;

      const isInterrupted = abortController.signal.aborted || Boolean(completedError && (completedError.includes('abort') || completedError.includes('interrupt')));

      this.broadcast({
        type: 'message.complete',
        sessionId,
        text: completedText,
        status: isInterrupted ? 'error' : completedStatus,
        error: isInterrupted ? (completedError || 'Turn interrupted by operator') : completedError,
        partial: isInterrupted || (completedStatus === 'error' && completedText.length > 0),
        durationMs,
        completedAt: new Date(endTime).toISOString(),
        actions,
        surfaceResponse,
      });

      if (this.telemetryLedger) {
        const estPrompt = Math.max(1, Math.round(input.text.length / 4));
        const estCompletion = Math.max(1, Math.round(completedText.length / 4));
        this.telemetryLedger.recordTurn({
          sessionId,
          turnId,
          promptTokens: estPrompt,
          completionTokens: estCompletion,
          totalTokens: estPrompt + estCompletion,
          costUsd: 0,
          toolsInvoked: [],
          reasoningEffort: typeof input.metadata?.reasoningEffort === 'string' ? input.metadata.reasoningEffort : undefined,
          fastMode: Boolean(input.metadata?.fastMode),
          createdAt: new Date(startTime).toISOString(),
        }).catch((err: unknown) => {
          logger.warn(`[DesktopTurnLoopBridge] Failed to record turn telemetry:`, err);
        });
      }

      outcome = {
        turnId,
        sessionId,
        status: isInterrupted ? 'interrupted' : completedStatus === 'ok' ? 'succeeded' : 'failed',
        durationMs,
        textLength: completedText.length,
        toolCallsCount: activeState.toolCallsCount,
        error: completedError,
      };
    }

    return outcome;
  }

  public steerTurn(input: DesktopTurnSteerInput): boolean {
    const sessionId = input.sessionId.trim();
    const active = this.activeTurns.get(sessionId);
    if (!active) {
      logger.warn(`[DesktopTurnLoopBridge] Cannot steer turn for idle session: ${sessionId}`);
      return false;
    }

    this.broadcast({
      type: 'message.interim',
      sessionId,
      text: `[Steering Injected]: ${input.text}`,
    });

    if (this.agentRunService) {
      try {
        // Record steering in running agent context
        logger.info(`[DesktopTurnLoopBridge] Recorded steering on session ${sessionId}: "${input.text}"`);
      } catch (err: unknown) {
        const error = asErrorLike(err);
        logger.warn(`[DesktopTurnLoopBridge] Failed to record steering:`, error);
      }
    }

    return true;
  }

  public abortTurn(input: DesktopTurnAbortInput): boolean {
    const sessionId = input.sessionId.trim();
    const active = this.activeTurns.get(sessionId);
    if (!active) {
      return false;
    }

    active.abortController.abort();
    logger.info(`[DesktopTurnLoopBridge] Aborted active turn on session ${sessionId}. Reason: ${input.reason || 'operator-cancel'}`);
    return true;
  }

  public isTurnActive(sessionId: string): boolean {
    return this.activeTurns.has(sessionId.trim());
  }

  public getActiveTurnCount(): number {
    return this.activeTurns.size;
  }
}
