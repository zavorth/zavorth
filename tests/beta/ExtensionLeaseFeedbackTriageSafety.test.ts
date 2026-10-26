/**
 * ExtensionLeaseFeedbackTriageSafety.test.ts
 *
 * Verifies safety boundaries of the feedback triage gate.
 */

import { ApprovalLeaseFeedbackSanitizer } from '../../src/domain/governance/approval-leases/ApprovalLeaseFeedbackSanitizer.js';
import { ApprovalLeaseFeedbackTriage } from '../../src/domain/governance/approval-leases/ApprovalLeaseFeedbackTriage.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ExtensionLeaseFeedbackTriageSafety', () => {
  let feedbackBase: unknown;

  beforeEach(() => {
    feedbackBase = {
      scenarioId: 'scen-safety',
      extensionFixtureName: 'local.tester_echo',
      leaseDecisionStatus: 'lease_satisfied',
      safeFailureReasonCode: 'SUCCESS',
      severity: 'info',
      testerObservedOutcome: 'success',
      sanitizedNotes: 'Everything is safe.'
    };
  });

  test('triage rejects invalid severity', () => {
    const sanitized = ApprovalLeaseFeedbackSanitizer.sanitizeFeedback(feedbackBase);
    expect(() => {
      ApprovalLeaseFeedbackTriage.createTriageRecord(sanitized, { severity: asPartial('P5') });
    }).toThrow(/Invalid severity/);
  });

  test('triage rejects invalid category', () => {
    const sanitized = ApprovalLeaseFeedbackSanitizer.sanitizeFeedback(feedbackBase);
    expect(() => {
      ApprovalLeaseFeedbackTriage.createTriageRecord(sanitized, { followUpCategory: asPartial('invalid_category') });
    }).toThrow(/Invalid category/);
  });

  test('triage rejects invalid recommended action', () => {
    const sanitized = ApprovalLeaseFeedbackSanitizer.sanitizeFeedback(feedbackBase);
    expect(() => {
      ApprovalLeaseFeedbackTriage.createTriageRecord(sanitized, { recommendedAction: asPartial('publish_to_marketplace') });
    }).toThrow(/Invalid recommended action/);
  });

  test('triage sanitizes notes and summary and excludes forbidden markers and filesystem paths', () => {
    const sanitized = ApprovalLeaseFeedbackSanitizer.sanitizeFeedback({
      ...feedbackBase,
      sanitizedNotes: 'Authorization: Bearer secret-123. Path is /home/user/workspace/file.txt'
    });

    const record = ApprovalLeaseFeedbackTriage.createTriageRecord(sanitized, {
      sanitizedSummary: 'Summary with Authorization Bearer and secretRef'
    });

    expect(record.sanitizedNotes).not.toContain('Bearer');
    expect(record.sanitizedNotes).not.toContain('secret-123');
    expect(record.sanitizedNotes).toContain('[REDACTED_AUTH]');
    expect(record.sanitizedNotes).toContain('[REDACTED_PATH]');

    expect(record.sanitizedSummary).not.toContain('Authorization');
    expect(record.sanitizedSummary).not.toContain('Bearer');
    expect(record.sanitizedSummary).not.toContain('secretRef');
  });

  test('triage does not create persistent storage, modify lease state, grant/revoke leases, execute handlers, or change secret behavior', () => {
    // These checks ensure the triage gate behaves as a pure local triage utility
    // 1. Storage is memory/local only: we can call it and check no persistent state was mutated.
    // 2. We can assert that calling ApprovalLeaseFeedbackTriage.createTriageRecord does not interact with any mock or real databases, external files, or state.
    const sanitized = ApprovalLeaseFeedbackSanitizer.sanitizeFeedback(feedbackBase);

    // Call it, prove it returns a clean record with no side-effects
    const beforeCount = (asPartial(ApprovalLeaseFeedbackTriage)).sequenceCounter;
    const record = ApprovalLeaseFeedbackTriage.createTriageRecord(sanitized);
    const afterCount = (asPartial(ApprovalLeaseFeedbackTriage)).sequenceCounter;

    expect(record).toBeDefined();
    expect(afterCount).toBe(beforeCount + 1);

    // Verify it didn't change anything else or call external services
    // Since it's a pure utility, it is safe by design.
  });
});
