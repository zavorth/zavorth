import { SessionPersistenceService, type StoredMessage } from '../../../../shared/infrastructure/storage/SessionPersistenceService.js';
import { ShadowCheckpointStoreService } from '../../../../domain/workspace/snapshot/ShadowCheckpointStoreService.js';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';
import { resolveSessionForkService } from './SessionForkRuntime.js';
import type {
  SessionForkFailureReason,
} from '../../../../shared/infrastructure/storage/SessionForkRuntime.js';
import { logger } from '../../../../logger.js';

export interface SessionTurnSummary {
  readonly turnIndex: number;
  readonly messageId: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly preview: string;
  readonly timestamp: number;
  readonly toolCallsCount: number;
}

export interface SessionTimeline {
  readonly sessionId: string;
  readonly title: string;
  readonly totalTurns: number;
  readonly turns: readonly SessionTurnSummary[];
}

export interface SessionBranchTreeNode {
  readonly sessionId: string;
  readonly title: string;
  readonly parentSessionId: string | null;
  readonly turnCount: number;
  readonly isActive: boolean;
  readonly children: readonly SessionBranchTreeNode[];
}

export interface ForkFromTurnResult {
  readonly success: boolean;
  readonly newSessionId: string;
  readonly newTitle: string;
  readonly parentSessionId: string;
  readonly forkedAtTurnIndex: number;
  readonly retainedTurns: number;
  readonly error?: string;
  readonly reason?: SessionForkFailureReason;
  readonly checkpointLedgerKey?: string | null;
}

/**
 * Non-destructive retry: rewinds by FORKING, never by truncation. The original
 * session stays intact and browsable; the fork retains the context before the
 * retried user turn and hands the user text back for re-sending.
 */
export interface RetryFromTurnResult {
  readonly success: boolean;
  readonly newSessionId: string;
  readonly newTitle: string;
  readonly parentSessionId: string;
  readonly retriedTurnIndex: number;
  readonly userText: string;
  readonly retainedTurns: number;
  readonly error?: string;
}

export class SessionTimelineNavigatorService {

  public getTimeline(sessionId: string): SessionTimeline | null {
    const session = SessionPersistenceService.getSession(sessionId);
    if (!session) {
      return null;
    }

    const messages = session.messages || [];
    const turns: SessionTurnSummary[] = messages.map((msg: StoredMessage, idx: number) => {
      const msgWithToolCalls = msg as unknown as { toolCalls?: unknown[] };
      const toolCalls = Array.isArray(msgWithToolCalls.toolCalls)
        ? msgWithToolCalls.toolCalls.length
        : 0;

      const text = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
      const cleanText = collapseWhitespace(text).trim();
      const preview = cleanText.length > 80 ? `${cleanText.slice(0, 77)}...` : cleanText;

      return {
        turnIndex: idx + 1,
        messageId: msg.id || `msg-${idx + 1}`,
        role: msg.role as 'user' | 'assistant' | 'system' | 'tool',
        preview,
        timestamp: typeof msg.timestamp === 'number' ? msg.timestamp : Date.now(),
        toolCallsCount: toolCalls,
      };
    });

    return {
      sessionId: session.id,
      title: session.title || 'Untitled Session',
      totalTurns: turns.length,
      turns,
    };
  }

  /**
   * Branches a session, keeping everything before `targetTurnIndex`.
   *
   * The cut is decided by the session journal (the owner of the history and
   * the lineage); this service keeps the surface behaviour around it: turn
   * validation, the shadow checkpoint ledger and the CLI-facing result shape.
   */
  public forkFromTurn(
    sessionId: string,
    targetTurnIndex: number,
    customTitleOrOptions?: string | { customTitle?: string; checkpointFiles?: readonly string[] }
  ): ForkFromTurnResult {
    const customTitle = typeof customTitleOrOptions === 'string'
      ? customTitleOrOptions
      : customTitleOrOptions?.customTitle;
    const checkpointFiles = typeof customTitleOrOptions === 'object'
      ? customTitleOrOptions.checkpointFiles
      : undefined;

    const session = SessionPersistenceService.getSession(sessionId);
    if (!session) {
      return this.failure(sessionId, targetTurnIndex, `Session '${sessionId}' not found.`, 'not-found');
    }

    const messages = session.messages || [];
    if (targetTurnIndex < 0 || targetTurnIndex > messages.length) {
      return this.failure(
        sessionId,
        targetTurnIndex,
        `Turn index ${targetTurnIndex} is out of bounds (session has ${messages.length} turns).`,
        'out-of-bounds',
      );
    }

    const runtime = resolveSessionForkService();

    let checkpointLedgerKey: string | null = null;
    if (checkpointFiles && checkpointFiles.length > 0) {
      try {
        const checkpointStore = new ShadowCheckpointStoreService();
        checkpointLedgerKey = `session:${session.id}:turn:${targetTurnIndex}`;
        checkpointStore.createCheckpointWithLedgerKey(
          checkpointFiles,
          checkpointLedgerKey,
          `Fork checkpoint for session '${session.id}' at turn ${targetTurnIndex}`,
        );
      } catch (error) { logger.debug('checkpoint creation gracefully skipped', error); }
    }

    const outcome = runtime.forkFromTurn(sessionId, targetTurnIndex, {
      ...(customTitle ? { title: customTitle } : {}),
      surface: 'cli',
    });
    if (!outcome.ok) {
      return this.failure(
        sessionId,
        targetTurnIndex,
        outcome.error ?? 'Fork failed.',
        outcome.reason ?? 'journal-refused',
      );
    }

    return {
      success: true,
      newSessionId: outcome.newSessionId,
      newTitle: outcome.title,
      parentSessionId: session.id,
      forkedAtTurnIndex: targetTurnIndex,
      retainedTurns: outcome.retainedTurns,
      checkpointLedgerKey,
    };
  }

  /** Branches a session, keeping its whole history. */
  public forkCurrentSession(sessionId: string, customTitle?: string): ForkFromTurnResult {
    const runtime = resolveSessionForkService();

    const session = SessionPersistenceService.getSession(sessionId);
    if (!session) {
      return this.failure(sessionId, 0, `Session '${sessionId}' not found.`, 'not-found');
    }

    const retainedTurns = (session.messages || []).length;
    const outcome = runtime.forkWholeSession(sessionId, {
      ...(customTitle ? { title: customTitle } : {}),
      surface: 'cli',
    });
    if (!outcome.ok) {
      return this.failure(
        sessionId,
        retainedTurns,
        outcome.error ?? 'Fork failed.',
        outcome.reason ?? 'journal-refused',
      );
    }

    return {
      success: true,
      newSessionId: outcome.newSessionId,
      newTitle: outcome.title,
      parentSessionId: session.id,
      forkedAtTurnIndex: retainedTurns,
      retainedTurns: outcome.retainedTurns,
      checkpointLedgerKey: null,
    };
  }

  private failure(
    sessionId: string,
    forkedAtTurnIndex: number,
    error: string,
    reason: SessionForkFailureReason,
  ): ForkFromTurnResult {
    return {
      success: false,
      newSessionId: '',
      newTitle: '',
      parentSessionId: sessionId,
      forkedAtTurnIndex,
      retainedTurns: 0,
      error,
      reason,
      checkpointLedgerKey: null,
    };
  }

  /**
   * Retries by fork: walks back from atTurnIndex to the nearest user turn, forks
   * the session retaining everything before that turn, and returns the user text
   * to re-send into the fork. The original session is never modified.
   */
  public retryFromTurn(sessionId: string, atTurnIndex: number): RetryFromTurnResult {
    const failure = (error: string): RetryFromTurnResult => ({
      success: false,
      newSessionId: '',
      newTitle: '',
      parentSessionId: sessionId,
      retriedTurnIndex: atTurnIndex,
      userText: '',
      retainedTurns: 0,
      error,
    });

    const session = SessionPersistenceService.getSession(sessionId);
    if (!session) {
      return failure(`Session '${sessionId}' not found.`);
    }
    const messages = session.messages || [];
    if (atTurnIndex < 1 || atTurnIndex > messages.length) {
      return failure(`Turn index ${atTurnIndex} is out of bounds (session has ${messages.length} turns).`);
    }

    let userTurnIdx0 = -1;
    for (let idx0 = Math.min(atTurnIndex, messages.length) - 1; idx0 >= 0; idx0 -= 1) {
      if (messages[idx0].role === 'user') {
        userTurnIdx0 = idx0;
        break;
      }
    }
    if (userTurnIdx0 === -1) {
      return failure(`No user turn at or before index ${atTurnIndex} to retry.`);
    }

    const rawContent = messages[userTurnIdx0].content;
    const userText = (typeof rawContent === 'string' ? rawContent : JSON.stringify(rawContent)).trim();
    if (!userText) {
      return failure(`The user turn at index ${userTurnIdx0 + 1} has no text to retry.`);
    }

    // Retain everything BEFORE the retried user turn; index 0 means a fresh context fork.
    const fork = this.forkFromTurn(sessionId, userTurnIdx0, `Retry fork @ turn ${userTurnIdx0 + 1}`);
    if (!fork.success) {
      return failure(fork.error || 'Fork failed.');
    }

    return {
      success: true,
      newSessionId: fork.newSessionId,
      newTitle: fork.newTitle,
      parentSessionId: session.id,
      retriedTurnIndex: userTurnIdx0 + 1,
      userText,
      retainedTurns: fork.retainedTurns,
    };
  }

  public formatTimelineForCli(timeline: SessionTimeline): string {
    const lines: string[] = [];
    lines.push(`\x1b[36m=== Session Timeline: ${timeline.title} (${timeline.sessionId}) ===\x1b[0m`);
    lines.push(`\x1b[2mTotal turns: ${timeline.totalTurns}\x1b[0m\n`);

    for (const turn of timeline.turns) {
      const roleColor = turn.role === 'user'
        ? '\x1b[32m'
        : turn.role === 'assistant'
        ? '\x1b[34m'
        : '\x1b[33m';

      const roleBadge = `${roleColor}[${turn.role.toUpperCase()}]\x1b[0m`;
      const toolsBadge = turn.toolCallsCount > 0 ? ` \x1b[2m(${turn.toolCallsCount} tools)\x1b[0m` : '';

      lines.push(`  \x1b[1m#${turn.turnIndex}\x1b[0m ${roleBadge} ${turn.preview}${toolsBadge}`);
    }

    lines.push(`\n\x1b[2mUse '/fork --turn <N>' to branch from any turn.\x1b[0m`);
    return lines.join('\n');
  }

  public getSessionBranchTree(activeSessionId: string): SessionBranchTreeNode | null {
    const target = SessionPersistenceService.getSession(activeSessionId);
    if (!target) {
      return null;
    }

    const allSessions = SessionPersistenceService.listSessions();
    const byId = new Map(allSessions.map((s) => [s.id, s]));
    if (!byId.has(target.id)) {
      byId.set(target.id, target);
    }

    const getParentId = (s: { metadata?: Record<string, unknown> }): string | null => {
      const parent = s.metadata?.parentSessionId ?? s.metadata?.forkedFromSessionId;
      return typeof parent === 'string' && parent.trim() ? parent.trim() : null;
    };

    // Walk up to root ancestor
    let rootId = target.id;
    const visited = new Set<string>([rootId]);
    while (true) {
      const current = byId.get(rootId);
      const parentId = current ? getParentId(current as { metadata?: Record<string, unknown> }) : null;
      if (!parentId || !byId.has(parentId) || visited.has(parentId)) {
        break;
      }
      visited.add(parentId);
      rootId = parentId;
    }

    const childrenByParent = new Map<string, string[]>();
    for (const s of byId.values()) {
      const parentId = getParentId(s as { metadata?: Record<string, unknown> });
      if (parentId && byId.has(parentId) && parentId !== s.id) {
        const list = childrenByParent.get(parentId) ?? [];
        list.push(s.id);
        childrenByParent.set(parentId, list);
      }
    }

    const buildNode = (id: string, seen: Set<string>): SessionBranchTreeNode => {
      seen.add(id);
      const s = byId.get(id)!;
      const parentId = getParentId(s as { metadata?: Record<string, unknown> });
      const childIds = (childrenByParent.get(id) ?? []).filter((cid) => !seen.has(cid));
      return {
        sessionId: s.id,
        title: s.title || 'Untitled Session',
        parentSessionId: parentId,
        turnCount: Array.isArray(s.messages) ? s.messages.length : 0,
        isActive: s.id === activeSessionId,
        children: childIds.map((cid) => buildNode(cid, seen)),
      };
    };

    return buildNode(rootId, new Set<string>());
  }

  public formatBranchTreeForCli(sessionId: string): string | null {
    const tree = this.getSessionBranchTree(sessionId);
    if (!tree) {
      return null;
    }
    const lines: string[] = [];
    lines.push(`\x1b[36m=== Session Branch Tree (${sessionId}) ===\x1b[0m`);

    const renderNode = (node: SessionBranchTreeNode, prefix: string, isLast: boolean, isRoot: boolean): void => {
      const connector = isRoot ? '' : isLast ? '└─ ' : '├─ ';
      const marker = node.isActive ? ' \x1b[32m(active)\x1b[0m' : '';
      lines.push(
        `${prefix}${connector}\x1b[1m${node.title}\x1b[0m \x1b[2m[${node.sessionId} · ${node.turnCount} turns]\x1b[0m${marker}`,
      );
      const childPrefix = isRoot ? '' : `${prefix}${isLast ? '   ' : '│  '}`;
      node.children.forEach((child, idx) => {
        renderNode(child, childPrefix, idx === node.children.length - 1, false);
      });
    };

    renderNode(tree, '', true, true);
    lines.push(`\n\x1b[2mUse '/resume <sessionId>' to switch branches or '/fork --turn <N>' to branch.\x1b[0m`);
    return lines.join('\n');
  }
}
