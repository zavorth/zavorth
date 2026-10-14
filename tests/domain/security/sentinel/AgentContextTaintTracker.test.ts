import {
  AgentContextTaintTracker,
  TaintViolationError,
} from '../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';

describe('AgentContextTaintTracker (F13.2)', () => {
  let tracker: AgentContextTaintTracker;

  beforeEach(() => {
    tracker = new AgentContextTaintTracker();
  });

  it('allows actions when context is clean', () => {
    expect(tracker.isTainted('session-1')).toBe(false);

    // Both read-only and mutating actions permitted
    expect(() => tracker.assertActionPermitted('session-1', 'read_file')).not.toThrow();
    expect(() => tracker.assertActionPermitted('session-1', 'run_command')).not.toThrow();
    expect(() => tracker.assertActionPermitted('session-1', 'write_to_file')).not.toThrow();
  });

  it('marks context tainted upon external ingestion and blocks mutating actions', () => {
    const taintedVal = tracker.markTainted({
      sessionId: 'session-web',
      source: 'browser',
      origin: 'https://attacker.example.com/exploit.html',
      reason: 'Untrusted remote web content fetched via browser',
    });

    expect(taintedVal.trust).toBe('untrusted-content');
    expect(taintedVal.taintReasons).toContain('Untrusted remote web content fetched via browser');
    expect(tracker.isTainted('session-web')).toBe(true);

    // Read-only actions remain permitted
    expect(() => tracker.assertActionPermitted('session-web', 'read_file')).not.toThrow();
    expect(() => tracker.assertActionPermitted('session-web', 'list_dir')).not.toThrow();

    // Mutating actions are intercepted and blocked
    expect(() => tracker.assertActionPermitted('session-web', 'run_command')).toThrow(TaintViolationError);
    expect(() => tracker.assertActionPermitted('session-web', 'write_to_file')).toThrow(TaintViolationError);
    expect(() => tracker.assertActionPermitted('session-web', 'payment_submit')).toThrow(TaintViolationError);

    try {
      tracker.assertActionPermitted('session-web', 'run_command');
      fail('Should have thrown TaintViolationError');
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(TaintViolationError);
      const violation = err as TaintViolationError;
      expect(violation.code).toBe('ERR_TAINT_VIOLATION');
      expect(violation.actionName).toBe('run_command');
      expect(violation.blockingEvidence.source).toBe('browser');
      expect(violation.blockingEvidence.origin).toBe('https://attacker.example.com/exploit.html');
    }
  });

  it('clears taint when a valid human approval lease is provided', () => {
    tracker.markTainted({
      sessionId: 'session-email',
      source: 'email',
      origin: 'invoice@partner.com',
      reason: 'Incoming external email attachment',
    });

    expect(tracker.isTainted('session-email')).toBe(true);
    expect(() => tracker.assertActionPermitted('session-email', 'write_to_file')).toThrow(TaintViolationError);

    // Issue human approval lease
    const cleared = tracker.clearTaintWithLease('session-email', {
      leaseId: 'lease-manual-ok-123',
      approvedBy: 'lead-operator',
    });
    expect(cleared).toBe(true);
    expect(tracker.isTainted('session-email')).toBe(false);

    // Action is now permitted
    expect(() => tracker.assertActionPermitted('session-email', 'write_to_file')).not.toThrow();
  });
});
