import { createHash, randomUUID } from 'node:crypto';
import type { DesktopTurnLoopBridgeService } from './DesktopTurnLoopBridgeService.js';
import type { ZavorthSessionContinuumService, SessionContinuumSnapshot } from '../../../../../domain/sessions/session/ZavorthSessionContinuumService.js';
import { ZavorthTrajectoryCompressorService, type TrajectoryTurn } from '../../../../../infrastructure/compression/ZavorthTrajectoryCompressorService.js';
import { logger } from '../../../../../logger.js';

export interface DesktopResumeMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly createdAt: string;
  readonly toolCalls?: readonly {
    readonly id: string;
    readonly name: string;
    readonly args: Readonly<Record<string, unknown>>;
    readonly result?: string | null;
  }[];
}

export interface DesktopSessionResumeSnapshot {
  readonly session_id: string;
  readonly session_key?: string;
  readonly running: boolean;
  readonly inflight: boolean;
  readonly message_count: number;
  readonly messages: readonly DesktopResumeMessage[];
  readonly open_requests: readonly {
    readonly id: string;
    readonly method: string;
    readonly params: Readonly<Record<string, unknown>>;
  }[];
  readonly pending_approval?: {
    readonly request_id: string;
    readonly command?: string;
    readonly description?: string;
    readonly choices?: readonly string[];
  } | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface DesktopSessionCompactionReceipt {
  readonly receiptId: string;
  readonly sessionId: string;
  readonly previousTurnCount: number;
  readonly remainingTurnCount: number;
  readonly originalTokens: number;
  readonly compressedTokens: number;
  readonly savingsPercentage: number;
  readonly sha256Digest: string;
  readonly compactedAt: string;
}

export interface DesktopSessionSummary {
  readonly sessionId: string;
  readonly title: string;
  readonly updatedAt: string;
  readonly messageCount: number;
}

export class DesktopSessionResumeCompactionService {
  private readonly compressor = new ZavorthTrajectoryCompressorService();

  constructor(
    private readonly turnLoopBridge?: DesktopTurnLoopBridgeService | null,
    private readonly sessionContinuum?: ZavorthSessionContinuumService | null,
  ) {}

  public async resumeSession(input: { sessionId: string; profile?: string | null }): Promise<DesktopSessionResumeSnapshot> {
    const sessionId = input.sessionId.trim() || 'default-session';
    const isRunning = Boolean(this.turnLoopBridge?.isTurnActive(sessionId));

    const continuumSnapshot = this.sessionContinuum?.restoreSnapshot(sessionId);
    const messages: DesktopResumeMessage[] = [];

    if (continuumSnapshot?.trajectoryTurns) {
      for (const turn of continuumSnapshot.trajectoryTurns) {
        messages.push({
          id: turn.id,
          role: turn.role,
          content: turn.content,
          createdAt: new Date().toISOString(),
          toolCalls: turn.toolCalls?.map((tc) => ({
            id: tc.toolCallId || `tc-${randomUUID()}`,
            name: tc.toolName,
            args: { payload: tc.inputPayload },
            result: tc.outputPayload,
          })),
        });
      }
    }

    return {
      session_id: sessionId,
      session_key: sessionId,
      running: isRunning,
      inflight: isRunning,
      message_count: messages.length,
      messages,
      open_requests: [],
      pending_approval: null,
      metadata: continuumSnapshot?.metadata,
    };
  }

  public async compactSession(input: {
    sessionId: string;
    targetTokenBudget?: number;
  }): Promise<DesktopSessionCompactionReceipt> {
    const sessionId = input.sessionId.trim();
    const continuumSnapshot = this.sessionContinuum?.restoreSnapshot(sessionId);

    const rawTurns: readonly TrajectoryTurn[] = continuumSnapshot?.trajectoryTurns || [];
    const budget = input.targetTokenBudget || 4000;

    const compression = this.compressor.compressTrajectory(rawTurns, {
      targetTokenBudget: budget,
      protectedHeadTurnsCount: 2,
      protectedTailTurnsCount: 3,
    });

    if (this.sessionContinuum && continuumSnapshot) {
      const updatedSnapshot: SessionContinuumSnapshot = {
        ...continuumSnapshot,
        trajectoryTurns: compression.turns,
        updatedAt: Date.now(),
      };
      this.sessionContinuum.saveSnapshot(updatedSnapshot);
    }

    const receiptContent = `${sessionId}:${compression.compressedTurnsCount}:${Date.now()}`;
    const sha256Digest = createHash('sha256').update(receiptContent).digest('hex');

    logger.info(`[DesktopSessionResumeCompactionService] Compacted session ${sessionId}: reduced from ${compression.originalTotalTokens} to ${compression.compressedTotalTokens} tokens.`);

    return {
      receiptId: `compaction-rcpt-${randomUUID()}`,
      sessionId,
      previousTurnCount: rawTurns.length,
      remainingTurnCount: compression.turns.length,
      originalTokens: compression.originalTotalTokens,
      compressedTokens: compression.compressedTotalTokens,
      savingsPercentage: compression.tokenSavingsPercentage,
      sha256Digest,
      compactedAt: new Date().toISOString(),
    };
  }

  public async listSessions(): Promise<readonly DesktopSessionSummary[]> {
    if (!this.sessionContinuum) {
      return [];
    }

    const snapshots = this.sessionContinuum.listSnapshots();
    return snapshots.map((s) => ({
      sessionId: s.sessionId,
      title: s.sessionTitle || s.sessionId,
      updatedAt: new Date(s.updatedAt).toISOString(),
      messageCount: s.trajectoryTurns?.length || 0,
    }));
  }
}
