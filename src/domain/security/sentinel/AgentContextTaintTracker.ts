import { taintValue, type TaintedValue } from '../../../shared/runtime/taint/TaintedValue.js';
import type { ApprovalPostureAgentLineage } from '../../governance/posture/ApprovalPostureContract.js';
import { logger } from '../../../logger.js';

export type TaintLevel = 'CLEAN' | 'TAINTED';

export interface TaintEvidence {
  source: 'browser' | 'email' | 'channel_message' | 'external_file' | 'web_fetch' | string;
  origin: string;
  reason: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

/**
 * A message that carried the untrusted payload into the session history.
 * Kept in tracker memory only — never persisted, never logged — so the
 * quarantine handler can mask or expunge it from the LLM-visible history
 * before an untaint lease takes effect (CORRECTION A: otherwise the LLM
 * re-executes the injection under the new mandate).
 */
export interface TaintQuarantineRecord {
  messageId: string | null;
  role: string | null;
  content: string;
  capturedAt: string;
}

export interface TaintOffendingMessage {
  messageId?: string | null;
  role?: string | null;
  content: string;
}

export interface ContextQuarantineOutcome {
  masked: boolean;
  reason?: string;
}

/** Masks/expunges one offending message from the session history. */
export type ContextQuarantineHandler = (record: TaintQuarantineRecord) => ContextQuarantineOutcome;

export interface TaintSessionState {
  sessionId: string;
  level: TaintLevel;
  evidenceList: TaintEvidence[];
  quarantineRecords: TaintQuarantineRecord[];
  untaintLeaseId?: string | null;
  untaintApprovedBy?: string | null;
  /** Workspace the tainted chain is bound to (Phase 4 scoped containment). */
  workspaceId?: string | null;
  /** Delegation lineage bound at taint time (Phase 4 scoped containment). */
  lineage?: ApprovalPostureAgentLineage | null;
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
 * Whole-Agent Context Taint Tracker.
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
        quarantineRecords: [],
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

  public getQuarantineRecords(sessionId: string = 'default'): readonly TaintQuarantineRecord[] {
    const session = this.getOrCreateSession(sessionId);
    return session.quarantineRecords;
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
    offendingMessage?: TaintOffendingMessage | null;
    workspaceId?: string | null;
    lineage?: ApprovalPostureAgentLineage | null;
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
    if (input.workspaceId !== undefined) {
      session.workspaceId = input.workspaceId;
    }
    if (input.lineage !== undefined) {
      session.lineage = input.lineage;
    }
    if (input.offendingMessage && input.offendingMessage.content) {
      session.quarantineRecords.push({
        messageId: input.offendingMessage.messageId ?? null,
        role: input.offendingMessage.role ?? null,
        content: input.offendingMessage.content,
        capturedAt: evidence.timestamp,
      });
    }

    logger.warn(`[TaintTracker] Context marked TAINTED for session "${key}"`, {
      source: evidence.source,
      origin: evidence.origin,
      reason: evidence.reason,
      quarantineCaptured: Boolean(input.offendingMessage?.content),
    });

    return taintValue({
      value: `Tainted content from ${input.origin}`,
      source: input.source,
      trust: 'untrusted-content',
      taintReasons: [input.reason],
      metadata: input.metadata,
    });
  }

  /**
   * Clears the TAINTED status of a session upon presentation of a valid signed
   * human approval lease, enforcing Context Quarantine (CORRECTION A): when
   * offending messages were captured, the lease is issued ONLY after a
   * quarantine handler has masked or expunged every one of them from the
   * session history. Without a handler — or if any message stays unmasked —
   * the lease is refused and the taint persists, so the LLM can never
   * re-execute the original injection under the fresh mandate.
   */
  public clearTaintWithLease(
    sessionId: string,
    lease: { leaseId: string; approvedBy: string },
    options?: { historyQuarantine?: ContextQuarantineHandler },
  ): boolean {
    const session = this.getOrCreateSession(sessionId);
    if (!lease.leaseId || !lease.approvedBy) {
      return false;
    }

    if (session.quarantineRecords.length > 0) {
      const quarantine = options?.historyQuarantine;
      if (!quarantine) {
        logger.warn(
          `[TaintTracker] Untaint lease ${lease.leaseId} refused for session "${sessionId}": ${session.quarantineRecords.length} offending message(s) still require history quarantine.`,
        );
        return false;
      }
      for (const record of session.quarantineRecords) {
        const outcome = quarantine(record);
        if (!outcome.masked) {
          logger.warn(
            `[TaintTracker] Untaint lease ${lease.leaseId} refused for session "${sessionId}": history quarantine failed (${outcome.reason || 'unmasked message'}).`,
          );
          return false;
        }
      }
    }

    const quarantinedCount = session.quarantineRecords.length;
    session.level = 'CLEAN';
    session.quarantineRecords = [];
    session.untaintLeaseId = lease.leaseId;
    session.untaintApprovedBy = lease.approvedBy;

    logger.info(
      `[TaintTracker] Taint status cleared for session "${sessionId}" via lease ${lease.leaseId} by ${lease.approvedBy} (history quarantined: ${quarantinedCount})`,
    );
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
