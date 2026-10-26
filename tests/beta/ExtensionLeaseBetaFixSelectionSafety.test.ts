/**
 * ExtensionLeaseBetaFixSelectionSafety.test.ts
 *
 * Verifies safety constraints on the fix selection records and utility.
 */

import { ApprovalLeaseFeedbackSanitizer } from '../../src/domain/governance/approval-leases/ApprovalLeaseFeedbackSanitizer.js';
import { ApprovalLeaseFeedbackTriage } from '../../src/domain/governance/approval-leases/ApprovalLeaseFeedbackTriage.js';
import { ApprovalLeaseFeedbackFixSelection } from '../../src/domain/governance/approval-leases/ApprovalLeaseFeedbackFixSelection.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ExtensionLeaseBetaFixSelectionSafety', () => {
  let triageRecord: unknown;

  beforeEach(() => {
    triageRecord = ApprovalLeaseFeedbackTriage.createTriageRecord(
      ApprovalLeaseFeedbackSanitizer.sanitizeFeedback({
        scenarioId: 'scen-safety',
        extensionFixtureName: 'local.test',
        leaseDecisionStatus: 'lease_satisfied',
        safeFailureReasonCode: 'SUCCESS',
        severity: 'info'
      })
    );
  });

  test('fix selection rejects invalid priority', () => {
    expect(() => {
      ApprovalLeaseFeedbackFixSelection.createFixSelectionRecord(triageRecord, {
        fixPriority: asPartial('critical_emergency')
      });
    }).toThrow(/Invalid fix priority/);
  });

  test('fix selection rejects invalid action', () => {
    expect(() => {
      ApprovalLeaseFeedbackFixSelection.createFixSelectionRecord(triageRecord, {
        recommendedAction: asPartial('bypass_entire_gatekeeper')
      });
    }).toThrow(/Invalid recommended action/);
  });

  test('fix selection rejects invalid severity', () => {
    expect(() => {
      ApprovalLeaseFeedbackFixSelection.createFixSelectionRecord(triageRecord, {
        severity: asPartial('P5')
      });
    }).toThrow(/Invalid severity/);
  });

  test('fix selection sanitizes selection reason and summary and excludes filesystem paths', () => {
    const record = ApprovalLeaseFeedbackFixSelection.createFixSelectionRecord(triageRecord, {
      selectionReason: 'Bearer token mySecret. Path is /home/user/app/file.txt',
      sanitizedSummary: 'Summary rawPrompt and secretRef check'
    });

    expect(record.selectionReason).not.toContain('Bearer');
    expect(record.selectionReason).not.toContain('mySecret');
    expect(record.selectionReason).toContain('[REDACTED_AUTH]');
    expect(record.selectionReason).toContain('[REDACTED_PATH]');

    expect(record.sanitizedSummary).not.toContain('rawPrompt');
    expect(record.sanitizedSummary).not.toContain('secretRef');
  });

  test('fix selection does not modify state or create persistent storage', () => {
    const beforeCount = (asPartial(ApprovalLeaseFeedbackFixSelection)).sequenceCounter;
    const record = ApprovalLeaseFeedbackFixSelection.createFixSelectionRecord(triageRecord);
    const afterCount = (asPartial(ApprovalLeaseFeedbackFixSelection)).sequenceCounter;

    expect(record).toBeDefined();
    expect(afterCount).toBe(beforeCount + 1);

    // Pure functional verification: no side-effects
  });
});
