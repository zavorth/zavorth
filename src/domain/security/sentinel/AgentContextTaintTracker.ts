import { taintValue, type TaintedValue } from '../../../runtime/taint/TaintedValue.js';
import { logger } from '../../../logger.js';

export type TaintLevel = 'CLEAN' | 'TAINTED';

export interface TaintEvidence {
  source: 'browser' | 'email' | 'channel_message' | 'external_file' | 'web_fetch' | string;
  origin: string;
  reason: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface TaintSessionState {
  sessionId: string;
  level: TaintLevel;
  evidenceList: TaintEvidence[];
  untaintLeaseId?: string | null;
  untaintApprovedBy?: string | null;
}

export class TaintViolationError extends Error {
  public readonly code = 'ERR_TAINT_VIOLATION';
  public readonly sessionId: string;
  public readonly actionName: string;
  public readonly blockingEvidence: TaintEvidence;

  constructor(sessionId: string, actionName: string, evidence: TaintEvidence) {
    super(
      `Action "${actionName}" blocked: Agent context "${sessionId}" is TAINTED by ${evidence.source} (${evidence.origin}). Reason: ${evidence.reason}. Requires explicit human approval lease.`,
    );
    this.name = 'TaintViolationError';
    this.sessionId = sessionId;
    this.actionName = actionName;
    this.blockingEvidence = evidence;
  }
}

const DEFAULT_BLOCKED_ACTIONS_WHEN_TAINTED = new Set([
  'run_command',
  'shell_exec',
  'execute_command',
  'write_to_file',
  'edit_file',
  'replace_file_content',
  'delete_file',
  'payment_submit',
  'send_email',
  'external_http_post',
]);

/**
 * Whole-Agent Context Taint Tracker (F13.2).
 * Tracks tainted execution states across external ingestion points
 * (web browsers, emails, third-party messages, external files) and enforces
 * strict fail-closed interception against downstream mutating tool execution.
 */
export class AgentContextTaintTracker {
  private readonly sessions = new Map<string, TaintSessionState>();
  private readonly blockedActions: Set<string>;

  constructor(options?: { customBlockedActions?: string[] }) {
    this.blockedActions = new Set(options?.customBlockedActions || DEFAULT_BLOCKED_ACTIONS_WHEN_TAINTED);
  }

  public getOrCreateSession(sessionId: string): TaintSessionState {
    const key = sessionId || 'default';
    let state = this.sessions.get(key);
    if (!state) {
      state = {
        sessionId: key,
        level: 'CLEAN',
        evidenceList: [],
      };
      this.sessions.set(key, state);
    }
    return state;
  }

  public isTainted(sessionId: string = 'default'): boolean {
    const session = this.getOrCreateSession(sessionId);
    return session.level === 'TAINTED';
  }

  public getEvidence(sessionId: string = 'default'): readonly TaintEvidence[] {
    const session = this.getOrCreateSession(sessionId);
    return session.evidenceList;
  }

  /**
   * Marks a session as TAINTED by an external ingestion source.
   */
  public markTainted(input: {
    sessionId?: string;
    source: TaintEvidence['source'];
    origin: string;
    reason: string;
    metadata?: Record<string, unknown>;
  }): TaintedValue<string> {
    const key = input.sessionId || 'default';
    const session = this.getOrCreateSession(key);

    const evidence: TaintEvidence = {
      source: input.source,
      origin: input.origin,
      reason: input.reason,
      timestamp: new Date().toISOString(),
      metadata: input.metadata,
    };

    session.level = 'TAINTED';
    session.evidenceList.push(evidence);
    session.untaintLeaseId = null;
    session.untaintApprovedBy = null;

    logger.warn(`[TaintTracker] Context marked TAINTED for session "${key}"`, evidence);

    return taintValue({
      value: `Tainted content from ${input.origin}`,
      source: input.source,
      trust: 'untrusted-content',
      taintReasons: [input.reason],
      metadata: input.metadata,
    });
  }

  /**
   * Clears the TAINTED status of a session upon presentation of a valid signed human approval lease.
   */
  public clearTaintWithLease(
    sessionId: string,
    lease: { leaseId: string; approvedBy: string },
  ): boolean {
    const session = this.getOrCreateSession(sessionId);
    if (!lease.leaseId || !lease.approvedBy) {
      return false;
    }

    session.level = 'CLEAN';
    session.untaintLeaseId = lease.leaseId;
    session.untaintApprovedBy = lease.approvedBy;

    logger.info(`[TaintTracker] Taint status cleared for session "${sessionId}" via lease ${lease.leaseId} by ${lease.approvedBy}`);
    return true;
  }

  /**
   * Asserts whether an action is permitted under the current taint state.
   * Throws TaintViolationError if context is TAINTED and action is mutating.
   */
  public assertActionPermitted(sessionId: string, actionName: string): void {
    const session = this.getOrCreateSession(sessionId);
    if (session.level !== 'TAINTED') {
      return;
    }

    const normalizedAction = actionName.trim().toLowerCase();
    if (this.blockedActions.has(normalizedAction)) {
      const latestEvidence = session.evidenceList[session.evidenceList.length - 1] || {
        source: 'external',
        origin: 'unknown',
        reason: 'Context marked tainted',
        timestamp: new Date().toISOString(),
      };

      throw new TaintViolationError(sessionId, actionName, latestEvidence);
    }
  }

  /**
   * Resets all session states (primarily for testing).
   */
  public reset(): void {
    this.sessions.clear();
  }
}

export const globalAgentContextTaintTracker = new AgentContextTaintTracker();
