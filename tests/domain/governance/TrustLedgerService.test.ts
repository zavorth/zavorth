import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  TrustLedgerService,
} from '../../../src/domain/governance/infrastructure/trust/TrustLedgerService.js';
import {
  DEFAULT_TRUST_LEDGER_POLICY,
  type TrustLedgerPolicy,
} from '../../../src/contracts/trust/TrustLedgerContract.js';
import {
  UnifiedApprovalHarnessService,
} from '../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import {
  SystemLifecycleBus,
} from '../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { ApprovalReceipt } from '../../../src/contracts/approval/UnifiedApprovalContract.js';

describe('TrustLedgerService', () => {
  let tempDir: string;
  let dbPath: string;
  let lifecycleBus: SystemLifecycleBus;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-trust-ledger-test-'));
    dbPath = path.join(tempDir, 'ledger.db');
    lifecycleBus = new SystemLifecycleBus();
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  });

  it('graduates an entity through clean receipts and emits trust:graduated on bus', () => {
    const graduatedEvents: Array<{ entityId: string; previousTier: string; newTier: string }> = [];
    lifecycleBus.on('trust:graduated', (event) => {
      graduatedEvents.push(event);
    });

    const fixedNow = new Date('2026-05-10T10:00:00.000Z');
    const service = new TrustLedgerService({
      dbPath,
      lifecycleBus,
      now: () => fixedNow,
    });

    const skillId = 'skill:data-analyst';

    // 9 clean receipts -> still base tier
    for (let i = 1; i <= 9; i++) {
      const receipt: ApprovalReceipt = {
        receiptId: `rcpt-clean-${i}`,
        approvalId: `appr-${i}`,
        target: skillId,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator',
        resolvedAt: fixedNow.toISOString(),
      };
      service.recordReceipt(receipt);
    }

    let rep = service.getReputation(skillId);
    expect(rep).not.toBeNull();
    expect(rep?.currentTier).toBe('base');
    expect(rep?.cleanReceiptCount).toBe(9);
    expect(graduatedEvents).toHaveLength(0);

    // 10th receipt -> graduates to low tier (DEFAULT_TRUST_LEDGER_POLICY promoteAfter[0] = 10)
    service.recordReceipt({
      receiptId: 'rcpt-clean-10',
      approvalId: 'appr-10',
      target: skillId,
      choice: 'allow',
      scope: 'once',
      resolvedBy: 'operator',
      resolvedAt: fixedNow.toISOString(),
    });

    rep = service.getReputation(skillId);
    expect(rep?.currentTier).toBe('low');
    expect(rep?.cleanReceiptCount).toBe(10);
    expect(graduatedEvents).toHaveLength(1);
    expect(graduatedEvents[0].entityId).toBe(skillId);
    expect(graduatedEvents[0].previousTier).toBe('base');
    expect(graduatedEvents[0].newTier).toBe('low');

    // 20 more clean receipts (total 30) -> graduates to medium tier (promoteAfter[1] = 30)
    for (let i = 11; i <= 30; i++) {
      service.recordReceipt({
        receiptId: `rcpt-clean-${i}`,
        approvalId: `appr-${i}`,
        target: skillId,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator',
        resolvedAt: fixedNow.toISOString(),
      });
    }

    rep = service.getReputation(skillId);
    expect(rep?.currentTier).toBe('medium');
    expect(rep?.cleanReceiptCount).toBe(30);
    expect(graduatedEvents).toHaveLength(2);
    expect(graduatedEvents[1].previousTier).toBe('low');
    expect(graduatedEvents[1].newTier).toBe('medium');

    // Evaluation for medium risk under advanced posture passes
    const evalResult = service.evaluateTrust({
      entityId: skillId,
      riskLevel: 'medium',
      postureProfileId: 'advanced',
    });

    expect(evalResult.eligible).toBe(true);
    expect(evalResult.effectiveTier).toBe('medium');
    expect(evalResult.reason).toContain('auto_approved: 30 clean receipts; tier graduated; posture ceiling respected');
    expect(evalResult.evidenceReceiptIds).toContain('rcpt-clean-30');

    service.close();
  });

  it('immediately demotes entity to base tier on single failure/denial and emits trust:demoted', () => {
    const demotedEvents: Array<{ entityId: string; previousTier: string; newTier: string; reason: string }> = [];
    lifecycleBus.on('trust:demoted', (event) => {
      demotedEvents.push(event);
    });

    const service = new TrustLedgerService({ dbPath, lifecycleBus });
    const skillId = 'skill:web-scraper';

    // Reach 30 receipts
    for (let i = 1; i <= 30; i++) {
      service.recordReceipt({
        receiptId: `receipt-${i}`,
        approvalId: `appr-${i}`,
        target: skillId,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator',
        resolvedAt: new Date().toISOString(),
      });
    }

    expect(service.getReputation(skillId)?.currentTier).toBe('medium');

    // 1 failure receipt (choice: 'deny')
    service.recordReceipt({
      receiptId: 'receipt-fail-1',
      approvalId: 'appr-fail-1',
      target: skillId,
      choice: 'deny',
      scope: 'once',
      resolvedBy: 'operator',
      resolvedAt: new Date().toISOString(),
      reason: 'Hostile parameter injection detected in arguments',
    });

    const repAfterFail = service.getReputation(skillId);
    expect(repAfterFail?.currentTier).toBe('base');
    expect(repAfterFail?.cleanReceiptCount).toBe(0);
    expect(repAfterFail?.failureCount).toBe(1);

    expect(demotedEvents).toHaveLength(1);
    expect(demotedEvents[0].entityId).toBe(skillId);
    expect(demotedEvents[0].previousTier).toBe('medium');
    expect(demotedEvents[0].newTier).toBe('base');
    expect(demotedEvents[0].reason).toContain('Hostile parameter injection');

    // Subsequent evaluation for medium risk fails
    const evalResult = service.evaluateTrust({
      entityId: skillId,
      riskLevel: 'medium',
      postureProfileId: 'advanced',
    });
    expect(evalResult.eligible).toBe(false);

    service.close();
  });

  it('strictly respects posture ceiling: conservative posture blocks graduation auto-approval even with 100 receipts', () => {
    const service = new TrustLedgerService({ dbPath });
    const skillId = 'skill:crypto-tool';

    // 100 clean receipts
    for (let i = 1; i <= 100; i++) {
      service.recordReceipt({
        receiptId: `rcpt-safe-${i}`,
        approvalId: `appr-safe-${i}`,
        target: skillId,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator',
        resolvedAt: new Date().toISOString(),
      });
    }

    const rep = service.getReputation(skillId);
    expect(rep?.currentTier).toBe('medium');
    expect(rep?.cleanReceiptCount).toBe(100);

    // Conservative posture ceiling is 'base'
    const evalConservative = service.evaluateTrust({
      entityId: skillId,
      riskLevel: 'medium',
      postureProfileId: 'conservative',
    });

    expect(evalConservative.eligible).toBe(false);
    expect(evalConservative.effectiveTier).toBe('base');
    expect(evalConservative.postureCeilingRespected).toBe(false);
    expect(evalConservative.reason).toContain('ceiling (base) caps automated trust');

    // Advanced posture allows medium
    const evalAdvanced = service.evaluateTrust({
      entityId: skillId,
      riskLevel: 'medium',
      postureProfileId: 'advanced',
    });
    expect(evalAdvanced.eligible).toBe(true);
    expect(evalAdvanced.effectiveTier).toBe('medium');

    service.close();
  });

  it('guarantees idempotency when replaying the exact same receipts', () => {
    const service = new TrustLedgerService({ dbPath });
    const skillId = 'skill:idempotent-check';

    const sampleReceipt: ApprovalReceipt = {
      receiptId: 'replayed-receipt-xyz',
      approvalId: 'appr-replay-1',
      target: skillId,
      choice: 'allow',
      scope: 'once',
      resolvedBy: 'operator',
      resolvedAt: new Date().toISOString(),
    };

    service.recordReceipt(sampleReceipt);
    const firstRep = service.getReputation(skillId);
    expect(firstRep?.cleanReceiptCount).toBe(1);

    // Replay 5 times with identical receiptId
    for (let i = 0; i < 5; i++) {
      service.recordReceipt(sampleReceipt);
    }

    const repAfterReplay = service.getReputation(skillId);
    expect(repAfterReplay?.cleanReceiptCount).toBe(1);
    expect(repAfterReplay?.evidenceReceiptIds).toEqual(['replayed-receipt-xyz']);

    service.close();
  });

  it('integrates seamlessly with UnifiedApprovalHarnessService.decide()', () => {
    const service = new TrustLedgerService({ dbPath, lifecycleBus });
    const harness = new UnifiedApprovalHarnessService({
      trustLedger: service,
      lifecycleBus,
    });

    const action = 'skill:curated-assistant';

    // Without reputation, decide() requires approval
    const initialDecision = harness.decide({
      actionName: action,
      riskLevel: 'medium',
      actorContext: {
        actorId: 'user-1',
        actorType: 'human',
        channel: 'cli',
        sessionProfile: 'advanced',
      },
    });
    expect(initialDecision.autoApproved).toBe(false);

    // Earn trust via 30 clean receipts recorded through the harness
    for (let i = 1; i <= 30; i++) {
      harness.recordDecisionReceipt({
        approvalId: `appr-wire-${i}`,
        actionName: action,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'operator-alice',
        reason: 'Clean operational run',
      });
    }

    // Now decide() auto-approves via Trust Ledger with audit proof
    const autoDecision = harness.decide({
      actionName: action,
      riskLevel: 'medium',
      actorContext: {
        actorId: 'user-1',
        actorType: 'human',
        channel: 'cli',
        sessionProfile: 'advanced',
      },
    });

    expect(autoDecision.autoApproved).toBe(true);
    expect(autoDecision.receipt).toBeDefined();
    expect(autoDecision.receipt?.resolvedBy).toBe('trust_ledger:medium');
    expect(autoDecision.reason).toContain('auto_approved: 30 clean receipts; tier graduated; posture ceiling respected');

    service.close();
  });

  it('contains zero hardcoded magic thresholds in service, deriving all rules from the policy contract', () => {
    const customPolicy: TrustLedgerPolicy = {
      windowMs: 1000,
      promoteAfter: [
        {
          fromTier: 'base',
          toTier: 'high',
          promoteAfter: 3,
          maxAllowedRiskLevel: 'high',
        },
      ],
      demoteOn: {
        demoteOnFailure: true,
        demoteOnDrift: true,
        demoteOnAnomaly: true,
        fallbackTier: 'base',
      },
      postureCeilings: {
        custom: 'high',
      },
    };

    const service = new TrustLedgerService({ dbPath, policy: customPolicy });
    const toolId = 'tool:custom-fast-promote';

    for (let i = 1; i <= 3; i++) {
      service.recordReceipt({
        receiptId: `custom-rcpt-${i}`,
        approvalId: `appr-c-${i}`,
        target: toolId,
        choice: 'allow',
        scope: 'once',
        resolvedBy: 'admin',
        resolvedAt: new Date().toISOString(),
      });
    }

    const rep = service.getReputation(toolId);
    expect(rep?.currentTier).toBe('high');
    expect(rep?.cleanReceiptCount).toBe(3);

    const evalResult = service.evaluateTrust({
      entityId: toolId,
      riskLevel: 'high',
      postureProfileId: 'custom',
    });
    expect(evalResult.eligible).toBe(true);
    expect(evalResult.effectiveTier).toBe('high');

    service.close();
  });
});
