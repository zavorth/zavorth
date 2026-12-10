import { createHash, randomUUID } from 'node:crypto';
import {
  type PaymentConnectorMode,
  type PaymentExecutionInput,
  type PaymentExecutionResult,
  type PaymentIntentInput,
  type PaymentIntentResult,
  type PaymentPreviewResult,
  type PaymentReconciliationResult,
  type ZavorthPaymentConnector,
} from '../../../../../contracts/transaction/ZavorthPaymentConnectorContract.js';
import { ZavorthTransactionApprovalLedgerService } from '../ZavorthTransactionApprovalLedgerService.js';
import { ZavorthTransactionPlanePolicyService } from '../../../application/services/ZavorthTransactionPlanePolicyService.js';

export type PaperPaymentConnectorOptions = {
  id?: string;
  name?: string;
  mode?: PaymentConnectorMode;
  maxLiveSymbolicAmount?: number;
  ledgerService?: ZavorthTransactionApprovalLedgerService;
  policyService?: ZavorthTransactionPlanePolicyService;
  now?: () => Date;
};

type StoredIntent = PaymentIntentInput & {
  createdAt: string;
  expiresAt: string;
  receiptId: string;
};

type StoredExecution = {
  executionId: string;
  intentId: string;
  mode: PaymentConnectorMode;
  amount: number;
  currency: string;
  merchant: string;
  ledgerEntryId: string;
  executedAt: string;
  receipt: string;
  refunded: boolean;
  refundReceiptId?: string;
};

export class ZavorthPaperPaymentConnector implements ZavorthPaymentConnector {
  public readonly id: string;
  public readonly name: string;
  public readonly mode: PaymentConnectorMode;
  public readonly supportsLive: boolean;

  private readonly maxLiveSymbolicAmount: number;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly policyService: ZavorthTransactionPlanePolicyService;
  private readonly now: () => Date;

  private readonly intents = new Map<string, StoredIntent>();
  private readonly executions = new Map<string, StoredExecution>();

  public constructor(options: PaperPaymentConnectorOptions = {}) {
    this.id = options.id ?? 'zavorth.connector.payment.paper-certified';
    this.name = options.name ?? 'Zavorth Certified Paper Payment Connector';
    this.mode = options.mode ?? 'paper';
    this.supportsLive = false;
    this.maxLiveSymbolicAmount = options.maxLiveSymbolicAmount ?? 5.0;
    this.ledgerService = options.ledgerService ?? new ZavorthTransactionApprovalLedgerService();
    this.policyService = options.policyService ?? new ZavorthTransactionPlanePolicyService();
    this.now = options.now ?? (() => new Date());
  }

  public async initIntent(input: PaymentIntentInput): Promise<PaymentIntentResult> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const receiptId = `rcpt-intent-${createHash('sha256').update(`${input.intentId}:${input.amount}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    const stored: StoredIntent = {
      ...input,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
    this.intents.set(input.intentId, stored);

    const preview = this.ledgerService.buildPreviewFromText({
      text: `Payment intent ${input.intentId} of ${input.amount} ${input.currency} to ${input.merchant}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });
    this.ledgerService.recordPreview(preview, 'system');

    return {
      intentId: input.intentId,
      status: 'initiated',
      amount: input.amount,
      currency: input.currency,
      merchant: input.merchant,
      connectorId: this.id,
      mode: this.mode,
      createdAt: now.toISOString(),
      expiresAt,
      receiptId,
    };
  }

  public async preview(intentId: string): Promise<PaymentPreviewResult> {
    const intent = this.intents.get(intentId);
    if (!intent) {
      return {
        intentId,
        amount: 0,
        currency: 'USD',
        merchant: 'unknown',
        fees: 0,
        totalAmount: 0,
        mode: this.mode,
        approvalRequired: true,
        allowed: false,
        status: 'blocked',
        reason: `Payment intent ${intentId} not found`,
      };
    }

    const decision = this.policyService.evaluate({
      actor: 'system',
      actionKind: 'payment-submit',
      executionMode: this.mode === 'live' ? 'live' : 'paper',
      usesRealMoney: this.mode === 'live',
    });

    const fees = this.mode === 'live' ? 0.3 : 0.0;
    const totalAmount = intent.amount + fees;

    return {
      intentId: intent.intentId,
      amount: intent.amount,
      currency: intent.currency,
      merchant: intent.merchant,
      fees,
      totalAmount,
      mode: this.mode,
      approvalRequired: decision.explicitHumanApprovalRequired,
      allowed: decision.allowed,
      status: decision.allowed ? 'ready' : 'blocked',
      reason: decision.allowed ? undefined : decision.blockers.join(', '),
    };
  }

  public async execute(input: PaymentExecutionInput): Promise<PaymentExecutionResult> {
    const intent = this.intents.get(input.intentId);
    if (!intent) {
      return {
        executionId: `exec-failed-${randomUUID()}`,
        intentId: input.intentId,
        status: 'failed',
        mode: this.mode,
        amount: 0,
        currency: 'USD',
        merchant: 'unknown',
        ledgerEntryId: 'none',
        executedAt: this.now().toISOString(),
        receipt: '',
        error: `Payment intent ${input.intentId} not found`,
      };
    }

    const now = this.now();
    const executionId = `exec-${createHash('sha256').update(`${intent.intentId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    if (this.mode === 'live') {
      if (!input.allowLive) {
        return {
          executionId,
          intentId: intent.intentId,
          status: 'rejected',
          mode: 'live',
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: now.toISOString(),
          receipt: '',
          error: 'Live execution rejected: allowLive flag is required for live transactions',
        };
      }

      // Just-in-time consent artifact: live settlement requires the signed
      // approval-ledger entry produced by the unified decision card decision.
      // Owner phrases and separate activation rituals are forbidden.
      if (!input.approvalToken || input.confirmedByOwner !== true) {
        return {
          executionId,
          intentId: intent.intentId,
          status: 'rejected',
          mode: 'live',
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: now.toISOString(),
          receipt: '',
          error: 'Live execution rejected: signed consent artifact (approvalToken) from the unified decision card is required',
        };
      }

      if (intent.amount > this.maxLiveSymbolicAmount) {
        return {
          executionId,
          intentId: intent.intentId,
          status: 'rejected',
          mode: 'live',
          amount: intent.amount,
          currency: intent.currency,
          merchant: intent.merchant,
          ledgerEntryId: 'none',
          executedAt: now.toISOString(),
          receipt: '',
          error: `Live amount ${intent.amount} exceeds symbolic maximum ${this.maxLiveSymbolicAmount}`,
        };
      }

      return {
        executionId,
        intentId: intent.intentId,
        status: 'failed',
        mode: 'live',
        amount: intent.amount,
        currency: intent.currency,
        merchant: intent.merchant,
        ledgerEntryId: 'none',
        executedAt: now.toISOString(),
        receipt: '',
        error: 'Paper connector cannot settle live payments; configure a real payment rail (Open Banking, FedNow, UPI, Pix, SEPA Instant, CoDi, Stripe, or Web3)',
      };
    }

    const preview = this.ledgerService.buildPreviewFromText({
      text: `Execution for intent ${intent.intentId}: ${intent.amount} ${intent.currency}`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });

    const approvalEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: this.mode === 'live' ? 'Live transaction authorized by the signed consent artifact from the unified decision card' : 'Paper simulation authorized',
    });

    const receipt = `rcpt-exec-${executionId}-${approvalEntry.id}`;
    const storedExec: StoredExecution = {
      executionId,
      intentId: intent.intentId,
      mode: this.mode,
      amount: intent.amount,
      currency: intent.currency,
      merchant: intent.merchant,
      ledgerEntryId: approvalEntry.id,
      executedAt: now.toISOString(),
      receipt,
      refunded: false,
    };
    this.executions.set(executionId, storedExec);

    return {
      executionId,
      intentId: intent.intentId,
      status: this.mode === 'live' ? 'executed' : 'paper_simulated',
      mode: this.mode,
      amount: intent.amount,
      currency: intent.currency,
      merchant: intent.merchant,
      ledgerEntryId: approvalEntry.id,
      executedAt: now.toISOString(),
      receipt,
    };
  }

  public async reconcile(executionId: string, refundAuditTest = false): Promise<PaymentReconciliationResult> {
    const execution = this.executions.get(executionId);
    if (!execution) {
      return {
        reconciliationId: `recon-failed-${randomUUID()}`,
        executionId,
        status: 'discrepancy',
        amount: 0,
        currency: 'USD',
        ledgerConfirmed: false,
        receiptId: '',
      };
    }

    const now = this.now();
    const reconciliationId = `recon-${createHash('sha256').update(`${executionId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;

    let refundReceiptId: string | undefined;
    if (refundAuditTest) {
      execution.refunded = true;
      refundReceiptId = `rfnd-${createHash('sha256').update(`refund:${executionId}:${now.toISOString()}`).digest('hex').slice(0, 16)}`;
      execution.refundReceiptId = refundReceiptId;

      const preview = this.ledgerService.buildPreviewFromText({
        text: `Audited test refund for execution ${executionId}: ${execution.amount} ${execution.currency}`,
        kind: 'pay-bill',
        actionKind: 'refund-request',
        targetKind: 'bill',
      });
      this.ledgerService.decide({
        preview,
        actor: 'owner',
        decision: 'approved',
        reason: 'Automated test refund reconciled successfully',
      });
    }

    return {
      reconciliationId,
      executionId,
      status: refundAuditTest ? 'refunded' : 'reconciled',
      amount: execution.amount,
      currency: execution.currency,
      ledgerConfirmed: Boolean(execution.ledgerEntryId),
      receiptId: execution.receipt,
      refunded: execution.refunded,
      refundReceiptId,
    };
  }
}
