import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ZavorthTransactionJustInTimeExecutionService } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionJustInTimeExecutionService';
import { ZavorthTransactionApprovalLedgerService } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService';
import { ZavorthTransactionConnectorRegistryService } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService';
import { ZavorthPaperPaymentConnector } from '../../../../../src/domain/governance/infrastructure/transaction/connectors/ZavorthPaperPaymentConnector';
import { UnifiedApprovalHarnessService } from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus';
import { OrderedApprovalQueueService } from '../../../../../src/application/governance/OrderedApprovalQueueService';
import type { TrustLedgerService } from '../../../../../src/domain/governance/infrastructure/trust/TrustLedgerService';
import type { ZavorthTransactionConsentResolverPort } from '../../../../../src/contracts/transaction/ZavorthTransactionJustInTimeContract.js';

/**
 * GATE 1 — the order gate.
 *
 * A freshly configured connector plus a natural-language order must flow all
 * the way to settlement in ONE flow: unified decision card (with first
 * real-execution signaling) → natural confirmation ("pode mandar") →
 * successful execution with a durable receipt. No prior activation step, no
 * magic phrase, no exact-syntax matching — the consent resolver stands in for
 * the production model layer that understands any language.
 */
const now = new Date('2026-05-18T12:00:00.000Z');

/**
 * Deterministic stand-in for the production model-layer consent resolver
 * (embedding/LLM). It demonstrates language independence: Portuguese slang
 * and short English phrases both resolve. The transaction plane itself never
 * pattern-matches confirmation text.
 */
const modelConsentResolver: ZavorthTransactionConsentResolverPort = {
  resolveConsent(input) {
    const normalized = input.text.trim().toLowerCase();
    if (['pode mandar', 'manda', 'manda já', 'sim', 'yes', 'aprova', 'approve', 'go ahead'].includes(normalized)) {
      return { resolved: true, choice: 'allow', confidence: 0.98, reason: `Model resolved "${input.text}" as consent.` };
    }
    if (['não', 'nao', 'cancela', 'no', 'deny', 'deixa'].includes(normalized)) {
      return { resolved: true, choice: 'deny', confidence: 0.98, reason: `Model resolved "${input.text}" as refusal.` };
    }
    return {
      resolved: false,
      choice: 'deny',
      confidence: 0.2,
      reason: `Model could not confidently resolve "${input.text}" as consent or refusal.`,
    };
  },
};

describe('ZavorthTransactionJustInTimeFlow (integration)', () => {
  let tempDir: string;
  let ledger: ZavorthTransactionApprovalLedgerService;
  let registry: ZavorthTransactionConnectorRegistryService;
  let harness: UnifiedApprovalHarnessService;
  let service: ZavorthTransactionJustInTimeExecutionService;
  let clock: { current: Date };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-jit-flow-test-'));
    ledger = new ZavorthTransactionApprovalLedgerService({
      ledgerFile: path.join(tempDir, 'approval-ledger.jsonl'),
      now: () => clock.current,
    });
    // A freshly configured connector, exactly like /connect registers one:
    // it enters here and now — readiness is verified at the point of use.
    registry = new ZavorthTransactionConnectorRegistryService({ now: () => clock.current });
    registry.registerPaymentConnector(new ZavorthPaperPaymentConnector({
      ledgerService: ledger,
      now: () => clock.current,
    }));
    GrantVaultSqliteStore.setDefaultStore(new GrantVaultSqliteStore({ dbPath: ':memory:' }));
    harness = new UnifiedApprovalHarnessService({
      lifecycleBus: new SystemLifecycleBus(),
      queueService: new OrderedApprovalQueueService(),
      trustLedger: { recordReceipt: () => {} } as unknown as TrustLedgerService,
    });
    clock = { current: now };
    service = new ZavorthTransactionJustInTimeExecutionService({
      now: () => clock.current,
      approvalLedger: ledger,
      connectorRegistry: registry,
      approvalHarness: harness,
      consentResolver: modelConsentResolver,
    });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  afterAll(() => {
    GrantVaultSqliteStore.setDefaultStore(null);
  });

  async function requestHostingBillPayment() {
    return service.requestAction({
      // Natural language in Portuguese; the model layer supplies the
      // structured fields below in production (any of the 36 locales).
      text: 'Pagar a fatura de hospedagem de R$ 120,00',
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetLabel: 'Fatura de hospedagem',
      destination: 'Hosting Corp',
      amount: 120,
      currency: 'BRL',
      surface: 'telegram',
      actorId: 'grey',
      sessionId: 'jit-flow-session',
    });
  }

  it('flows a freshly configured connector from natural order to settled receipt in one flow', async () => {
    // 1. Natural order on a freshly configured connector — no activation step.
    const request = await requestHostingBillPayment();

    expect(request.status).toBe('decision-card-issued');
    expect(request.decisionId).toMatch(/^ztx-decision-/);
    expect(request.expiresAt).toBeTruthy();

    // 2. The unified decision card: clear summary, risks, first-execution flag,
    //    1-click confirm + typed natural confirmation, owner-only, TTL window.
    expect(request.summary).toEqual(
      expect.objectContaining({
        actionKind: 'payment-submit',
        amount: 120,
        currency: 'BRL',
        destination: 'Hosting Corp',
        riskLevel: 'high',
        firstRealExecution: true,
      }),
    );
    expect(request.readiness).toEqual(
      expect.objectContaining({
        ready: true,
        credentialReady: true,
        firstRealExecution: true,
      }),
    );
    expect(request.card).toEqual(
      expect.objectContaining({
        intent: 'approval',
        ownerOnly: true,
        expiresAt: request.expiresAt,
      }),
    );
    expect(request.card.bodyText).toContain('FIRST real execution');
    expect(request.card.metadata).toEqual(
      expect.objectContaining({
        transactionDecision: expect.objectContaining({
          firstRealExecution: true,
        }),
      }),
    );
    const confirmControl = request.card.controls.find((control) => control.kind === 'confirm');
    expect(confirmControl).toEqual(
      expect.objectContaining({
        confirmCommand: `/ztx confirm ${request.decisionId}`,
        cancelCommand: `/ztx cancel ${request.decisionId}`,
      }),
    );
    expect(request.card.controls.some((control) => control.kind === 'code_entry')).toBe(true);

    // Nothing executed at request time.
    expect(request.safety).toEqual(
      expect.objectContaining({
        noPreActivationStep: true,
        readinessVerifiedAtPointOfUse: true,
        externalSideEffects: false,
        liveActionApplied: false,
        liveExecutionAuthorized: false,
      }),
    );

    // 3. Natural confirmation in Portuguese slang — no exact syntax anywhere.
    const resolved = await service.resolveDecision({
      decisionId: request.decisionId,
      confirmationText: 'pode mandar',
      actorId: 'grey',
      channel: 'telegram',
    });

    expect(resolved.status).toBe('executed');
    expect(resolved.choice).toBe('allow');
    expect(resolved.executionId).toBeTruthy();
    expect(resolved.settlementReceipt).toMatch(/^rcpt-/);
    expect(resolved.securityLeaseEntryId).toMatch(/^ztx-approval-/);
    expect(resolved.approvalReceiptId).toMatch(/^receipt-/);
    expect(resolved.firstRealExecution).toBe(true);
    expect(resolved.safety).toEqual(
      expect.objectContaining({
        consentVerified: true,
        securityLeaseSigned: true,
        connectorPromotedAtPointOfUse: true,
        transactionSettled: true,
        durableReceipt: true,
        atomicOperation: true,
      }),
    );

    // 4. Durable receipt chain in the existing approval ledger.
    const decisionEntries = ledger.readLedger();
    expect(decisionEntries.map((entry) => entry.kind)).toEqual(
      expect.arrayContaining(['preview-recorded', 'approval-granted']),
    );
    const executionEntries = ledger.readExecutionLedger();
    expect(executionEntries).toHaveLength(1);
    expect(executionEntries[0]).toEqual(
      expect.objectContaining({
        kind: 'execution-settled',
        executionId: resolved.executionId,
        securityLeaseEntryId: resolved.securityLeaseEntryId,
        approvalReceiptId: resolved.approvalReceiptId,
        settlementStatus: 'paper_simulated',
        firstRealExecution: true,
        connectorMode: 'paper',
        liveActionApplied: true,
      }),
    );
    expect(executionEntries[0].payloadDigest).toHaveLength(64);
    expect(executionEntries[0].signature).toHaveLength(64);

    const summary = ledger.buildSummary();
    expect(summary.executionsSettled).toBe(1);
    expect(summary.liveActionsApplied).toBe(1);

    // 5. The next order on the same connector is no longer a first execution.
    const secondRequest = await requestHostingBillPayment();
    expect(secondRequest.status).toBe('decision-card-issued');
    expect(secondRequest.readiness.firstRealExecution).toBe(false);
    expect(secondRequest.card.bodyText).not.toContain('FIRST real execution');

    const secondResolved = await service.resolveDecision({
      decisionId: secondRequest.decisionId,
      choice: 'allow',
      actorId: 'grey',
    });
    expect(secondResolved.status).toBe('executed');
    expect(ledger.readExecutionLedger()[1]).toEqual(
      expect.objectContaining({ firstRealExecution: false }),
    );
  });

  it('denies cleanly with a durable rejection receipt and no settlement', async () => {
    const request = await requestHostingBillPayment();
    const resolved = await service.resolveDecision({
      decisionId: request.decisionId,
      confirmationText: 'cancela',
      actorId: 'grey',
    });

    expect(resolved.status).toBe('denied');
    expect(resolved.choice).toBe('deny');
    expect(resolved.executionId).toBeNull();
    expect(resolved.safety.transactionSettled).toBe(false);
    expect(ledger.readExecutionLedger()).toHaveLength(0);
    expect(ledger.readLedger().map((entry) => entry.kind)).toEqual(
      expect.arrayContaining(['preview-recorded', 'approval-rejected']),
    );
  });

  it('fails closed when the confirmation is ambiguous, without consuming the decision', async () => {
    const request = await requestHostingBillPayment();
    const ambiguous = await service.resolveDecision({
      decisionId: request.decisionId,
      confirmationText: 'maybe later, I guess',
      actorId: 'grey',
    });

    expect(ambiguous.status).toBe('pending-clarification');
    expect(ambiguous.safety.transactionSettled).toBe(false);
    expect(ledger.readExecutionLedger()).toHaveLength(0);

    // The decision window is still open: an explicit one-click choice still works.
    const clarified = await service.resolveDecision({
      decisionId: request.decisionId,
      choice: 'allow',
      actorId: 'grey',
    });
    expect(clarified.status).toBe('executed');
  });

  it('fails closed on unknown or already resolved decisions', async () => {
    const unknown = await service.resolveDecision({
      decisionId: 'ztx-decision-does-not-exist',
      choice: 'allow',
    });
    expect(unknown.status).toBe('blocked');
    expect(unknown.blockers).toContain('unknown_or_expired_decision');

    const request = await requestHostingBillPayment();
    await service.resolveDecision({ decisionId: request.decisionId, choice: 'allow', actorId: 'grey' });
    const replay = await service.resolveDecision({
      decisionId: request.decisionId,
      choice: 'allow',
      actorId: 'grey',
    });
    expect(replay.status).toBe('blocked');
    expect(replay.blockers).toContain('unknown_or_expired_decision');
  });

  it('closes the decision window fail-closed after the TTL deadline', async () => {
    const request = await requestHostingBillPayment();
    // payment-submit maps to a high-risk 15 minute decision window; sweep the
    // harness past the deadline the way the opportunistic sweeper does.
    harness.expireOverduePendingApprovals(new Date(Date.now() + 16 * 60 * 1000));

    const late = await service.resolveDecision({
      decisionId: request.decisionId,
      confirmationText: 'pode mandar',
      actorId: 'grey',
    });

    expect(late.status).toBe('blocked');
    expect(late.blockers).toContain('decision_window_closed');
    expect(late.safety.transactionSettled).toBe(false);
    expect(ledger.readExecutionLedger()).toHaveLength(0);
  });

  it('requires the model consent resolver for natural text and fails closed without it', async () => {
    const noResolverService = new ZavorthTransactionJustInTimeExecutionService({
      now: () => clock.current,
      approvalLedger: ledger,
      connectorRegistry: registry,
      approvalHarness: harness,
    });
    const request = await noResolverService.requestAction({
      text: 'Comprar créditos de API de 50 USD',
      kind: 'buy-api-credits',
      actionKind: 'api-credit-purchase',
      targetLabel: 'Créditos de API',
      amount: 50,
      currency: 'USD',
      actorId: 'grey',
    });

    const unresolved = await noResolverService.resolveDecision({
      decisionId: request.decisionId,
      confirmationText: 'pode mandar',
      actorId: 'grey',
    });

    expect(unresolved.status).toBe('pending-clarification');
    expect(unresolved.nextSteps[0]).toContain('model-driven consent resolver');
    expect(ledger.readExecutionLedger()).toHaveLength(0);
  });

  it('blocks requests with raw secrets before any card is issued', async () => {
    const request = await service.requestAction({
      text: 'Pagar com api_key=sk-super-secret-value-123456',
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      amount: 10,
      currency: 'BRL',
      actorId: 'grey',
    });

    expect(request.status).toBe('blocked');
    expect(request.decisionId).toBe('none');
    expect(JSON.stringify(request)).not.toContain('sk-super-secret-value-123456');
    expect(ledger.readExecutionLedger()).toHaveLength(0);
  });
});
