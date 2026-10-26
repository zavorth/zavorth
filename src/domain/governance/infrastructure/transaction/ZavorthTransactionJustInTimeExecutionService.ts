import { createHash } from 'node:crypto';

import {
  buildZavorthTransactionJustInTimeContractSnapshot,
  ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
  type ZavorthTransactionConsentResolution,
  type ZavorthTransactionConsentResolverPort,
  type ZavorthTransactionConnectorReadiness,
  type ZavorthTransactionDecisionSummary,
  type ZavorthTransactionJustInTimeContractSnapshot,
  type ZavorthTransactionJustInTimeRequestInput,
  type ZavorthTransactionJustInTimeRequestResult,
  type ZavorthTransactionJustInTimeResolveInput,
  type ZavorthTransactionJustInTimeResolveResult,
} from '../../../../contracts/transaction/ZavorthTransactionJustInTimeContract.js';
import type { ZavorthTransactionPreview } from '../../../../contracts/transaction/ZavorthTransactionPreviewContract.js';
import type { ZavorthTransactionRiskLevel } from '../../../../contracts/transaction/ZavorthTransactionPlaneContract.js';
import { type PaymentExecutionResult, type ZavorthPaymentConnector } from '../../../../contracts/transaction/ZavorthPaymentConnectorContract.js';

import { ZavorthTransactionPreviewService } from './ZavorthTransactionPreviewService.js';
import { ZavorthTransactionApprovalLedgerService } from './ZavorthTransactionApprovalLedgerService.js';
import { ZavorthTransactionConnectorRegistryService } from './ZavorthTransactionConnectorRegistryService.js';
import { TransactionCredentialResolverService } from './TransactionCredentialResolverService.js';
import { ZavorthPaperPaymentConnector } from './connectors/ZavorthPaperPaymentConnector.js';
import { getUnifiedApprovalHarness, type UnifiedApprovalHarnessService } from '../approvals/UnifiedApprovalHarnessService.js';
import type { ApprovalPostureRiskLevel } from '../../posture/ApprovalPostureContract.js';
import {
  SEMANTIC_CARD_CONTRACT_VERSION,
  type SemanticCard,
} from '../../../surface/application/surface-projection/SemanticControlContract.js';
import { logger } from '../../../../logger.js';

export type ZavorthTransactionJustInTimeRequestOutcome = ZavorthTransactionJustInTimeRequestResult & {
  /** The unified decision card projected on the requesting chat surface. */
  readonly card: SemanticCard;
};

type PendingDecision = {
  readonly decisionId: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly preview: ZavorthTransactionPreview;
  readonly connector: ZavorthPaymentConnector;
  readonly readiness: ZavorthTransactionConnectorReadiness;
  readonly summary: ZavorthTransactionDecisionSummary;
  readonly actorId: string;
  readonly channel: string;
};

type JustInTimeDeps = {
  now?: () => Date;
  previewService?: ZavorthTransactionPreviewService;
  approvalLedger?: ZavorthTransactionApprovalLedgerService;
  connectorRegistry?: ZavorthTransactionConnectorRegistryService;
  approvalHarness?: Pick<UnifiedApprovalHarnessService, 'registerPendingApproval' | 'getPendingApproval' | 'advanceApproval'>;
  /**
   * Model-layer consent resolver (embedding/LLM — any of the 36 locales,
   * slang, short phrases). When absent, natural text without a structured
   * choice fails closed to clarification instead of guessing.
   */
  consentResolver?: ZavorthTransactionConsentResolverPort;
  /** Circuit elo 2: LLM structured-output extraction of {kind, actionKind, targetKind, targetLabel, destination, amount, currency} from natural language. */
  intentExtractor?: { extract(text: string, locale?: string): Promise<{ kind?: string; actionKind?: string; targetKind?: string; targetLabel?: string; destination?: string; amount?: number; currency?: string }> };
};

/**
 * Just-in-time progressive escalation for the Zavorth transaction plane.
 *
 * The boss veto on activation rituals is implemented here end to end:
 *
 * 1. Lazy live promotion at the point of use — the concrete action request
 *    ("compre X", "transfira Z") verifies connector readiness and performs the
 *    paper→live transition inside its own flow. There is no "activate the
 *    connector" step and no `liveExecutionAuthorizedByDefault` pre-lock.
 *
 * 2. One unified decision card — clear action summary (amount, destination,
 *    risks), transparent first-real-execution signaling for the connector,
 *    and acceptance in a single click OR a natural confirmation ("sim",
 *    "pode mandar", "aprova" — any language, resolved by the model layer,
 *    never by exact-phrase matching).
 *
 * 3. Atomic execution — consent, the signed security lease (approval-ledger
 *    entry), lazy connector promotion and settlement happen in ONE operation
 *    with a durable receipt in the existing approval ledger.
 *
 * Intent inference is model-driven: the production model layer resolves
 * natural language into the structured request fields; this service never
 * keyword-matches free text.
 */
export class ZavorthTransactionJustInTimeExecutionService {
  private readonly now: () => Date;
  private readonly previewService: ZavorthTransactionPreviewService;
  private readonly approvalLedger: ZavorthTransactionApprovalLedgerService;
  private readonly connectorRegistry: ZavorthTransactionConnectorRegistryService;
  private readonly approvalHarness: NonNullable<JustInTimeDeps['approvalHarness']>;
  private readonly consentResolver: ZavorthTransactionConsentResolverPort | null;
  private readonly intentExtractor: { extract(text: string, locale?: string): Promise<{ kind?: string; actionKind?: string; targetKind?: string; targetLabel?: string; destination?: string; amount?: number; currency?: string }> } | null;
  private readonly decisions = new Map<string, PendingDecision>();
  private decisionSequence = 0;

  public constructor(deps: JustInTimeDeps = {}) {
    this.now = deps.now ?? (() => new Date());
    this.previewService = deps.previewService ?? new ZavorthTransactionPreviewService();
    this.approvalLedger = deps.approvalLedger ?? new ZavorthTransactionApprovalLedgerService({ now: this.now });
    this.connectorRegistry = deps.connectorRegistry ?? new ZavorthTransactionConnectorRegistryService({ now: this.now });
    if (!deps.connectorRegistry && !this.connectorRegistry.hasPaymentConnector()) {
      // F14.3 composition parity: the certified paper connector is registered
      // synchronously so the point-of-use readiness check always has an
      // honest default rail; live rails arrive via /connect registration.
      this.connectorRegistry.registerPaymentConnector(new ZavorthPaperPaymentConnector({ now: this.now }));
    }
    this.approvalHarness = deps.approvalHarness ?? getUnifiedApprovalHarness();
    this.consentResolver = deps.consentResolver ?? null;
    this.intentExtractor = deps.intentExtractor ?? null;
  }

  public buildSnapshot(): ZavorthTransactionJustInTimeContractSnapshot {
    return buildZavorthTransactionJustInTimeContractSnapshot();
  }

  /**
   * Phase 1 — the concrete action request. Connector readiness is verified
   * HERE, at the point of use, and a single unified decision card is issued.
   * No pre-activation, no separate approval card, no magic phrase.
   */
  public async requestAction(input: ZavorthTransactionJustInTimeRequestInput): Promise<ZavorthTransactionJustInTimeRequestOutcome> {
    const now = this.now();
    const channel = input.surface ?? 'chat';
    const actorId = input.actorId ?? 'owner';

    // Circuit elo 2: when the model-inferred fields are absent and text is
    // present, the LLM extracts the structured parameters from the natural
    // language request itself — no pre-parsing, no keyword gates.
    let enriched = input;
    const needsExtraction = !input.amount && !input.targetLabel && !!input.text?.trim();
    if (this.intentExtractor && needsExtraction) {
      try {
        const extracted = await this.intentExtractor.extract(input.text, input.sessionId);
        if (extracted.kind || extracted.actionKind || extracted.targetKind || extracted.targetLabel || extracted.destination || extracted.amount || extracted.currency) {
          enriched = {
            ...input,
            kind: input.kind ?? (extracted.kind as ZavorthTransactionJustInTimeRequestInput['kind']),
            actionKind: input.actionKind ?? (extracted.actionKind as ZavorthTransactionJustInTimeRequestInput['actionKind']),
            targetKind: input.targetKind ?? (extracted.targetKind as ZavorthTransactionJustInTimeRequestInput['targetKind']),
            targetLabel: input.targetLabel ?? extracted.targetLabel,
            destination: input.destination ?? extracted.destination,
            amount: input.amount ?? extracted.amount,
            currency: input.currency ?? extracted.currency,
          };
        }
      } catch (err) {
        logger.warn('[JustInTimeExecution] Intent extraction failed; proceeding with the raw request', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const preview = this.previewService.buildPreview({
      text: enriched.text,
      kind: input.kind,
      actionKind: input.actionKind,
      targetKind: input.targetKind,
      target: input.targetLabel ? { label: input.targetLabel } : undefined,
      conditions: input.conditions ? [...input.conditions] : undefined,
      amount: input.amount,
      currency: input.currency,
      channel,
      now,
    });

    if (preview.status !== 'ready-for-review') {
      return this.requestBlocked({
        input,
        now,
        preview,
        status: preview.status === 'blocked' ? 'blocked' : 'needs-clarification',
        blockers: preview.status === 'blocked' ? preview.policy.blockers : preview.validation.missingFields,
        nextSteps: preview.nextSteps,
      });
    }

    this.approvalLedger.recordPreview(preview, 'system');

    const readiness = this.resolveReadiness(input, preview);
    if (!readiness.ready) {
      return this.requestBlocked({
        input,
        now,
        preview,
        status: 'blocked',
        blockers: readiness.blockers,
        nextSteps: [
          'Configure the connector credentials (for example /connect stripe, /connect pix or the vault) and repeat the request — readiness is re-verified at the point of use, no activation step is required.',
          ...readiness.notes,
        ],
      });
    }

    const connector = this.resolveConnector(input.connectorId);
    if (!connector) {
      return this.requestBlocked({
        input,
        now,
        preview,
        status: 'blocked',
        blockers: ['connector_not_configured'],
        nextSteps: ['Configure a payment connector (for example /connect stripe or /connect pix) and repeat the request.'],
      });
    }

    const decisionId = buildDecisionId(input.text, now, ++this.decisionSequence);
    this.approvalHarness.registerPendingApproval({
      approvalId: decisionId,
      actionName: `transaction:${preview.intent.actionKind}`,
      sessionId: input.sessionId ?? 'transaction-plane',
      riskLevel: harnessRiskFor(preview.intent.riskLevel),
      actorContext: {
        actorId,
        actorType: 'human',
        channel,
      },
    });
    const pending = this.approvalHarness.getPendingApproval(decisionId);
    const expiresAt = pending?.expiresAt ?? new Date(now.getTime() + 15 * 60 * 1000).toISOString();

    // Connector intent initialized at the point of use — the settlement
    // itself happens only inside the atomic resolve operation.
    const intentId = decisionId;
    const amount = preview.quote.amount ?? null;
    const currency = preview.quote.currency ?? null;
    await connector.initIntent({
      intentId,
      amount: amount ?? 0,
      currency: currency ?? 'USD',
      merchant: input.destination ?? preview.intent.target.label,
      description: preview.intent.sourceText.slice(0, 200),
    });

    const summary: ZavorthTransactionDecisionSummary = {
      actionKind: preview.intent.actionKind,
      targetLabel: preview.intent.target.label,
      destination: input.destination ?? null,
      amount,
      currency,
      riskLevel: preview.intent.riskLevel,
      irreversible: preview.policy.decision.irreversibleAction,
      connectorId: connector.id,
      connectorName: connector.name,
      connectorMode: connector.mode,
      firstRealExecution: readiness.firstRealExecution,
      reasons: preview.policy.decision.reasons,
    };

    const decision: PendingDecision = {
      decisionId,
      createdAt: now.toISOString(),
      expiresAt,
      preview,
      connector,
      readiness,
      summary,
      actorId,
      channel,
    };
    this.decisions.set(decisionId, decision);

    const requestResult: ZavorthTransactionJustInTimeRequestOutcome = {
      version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
      decisionId,
      createdAt: now.toISOString(),
      expiresAt,
      status: 'decision-card-issued',
      summary,
      readiness,
      preview,
      approvalId: preview.approval.approvalId ?? null,
      blockers: [],
      nextSteps: [
        'Confirm on the decision card (one click or a natural reply in any language) before the deadline; the window closes fail-closed.',
      ],
      safety: {
        noPreActivationStep: true,
        readinessVerifiedAtPointOfUse: true,
        unifiedDecisionCard: true,
        firstExecutionSignaled: readiness.firstRealExecution,
        externalSideEffects: false,
        liveActionApplied: false,
        liveExecutionAuthorized: false,
        executableNow: false,
      },
      card: buildUnifiedDecisionCard(decision),
    };
    return requestResult;
  }

  /**
   * Phase 2 — the atomic settle operation. Consent (1-click choice or a
   * natural confirmation in any language), the signed security lease, lazy
   * connector promotion and settlement run as ONE operation; the durable
   * receipt lands in the existing approval ledger.
   */
  public async resolveDecision(input: ZavorthTransactionJustInTimeResolveInput): Promise<ZavorthTransactionJustInTimeResolveResult> {
    const resolvedAt = this.now().toISOString();
    const decision = this.decisions.get(input.decisionId);
    if (!decision) {
      return blockedResult(input.decisionId, resolvedAt, ['unknown_or_expired_decision'], [
        'Unknown, already-resolved or expired decision; request the action again to get a fresh decision card.',
      ]);
    }

    // Fail-closed on a closed decision window: once the harness pending record
    // is gone (TTL expiry sweep or already advanced), no consent can settle.
    if (!this.approvalHarness.getPendingApproval(input.decisionId)) {
      this.decisions.delete(input.decisionId);
      return blockedResult(input.decisionId, resolvedAt, ['decision_window_closed'], [
        'The decision window is closed (TTL fail-closed); request the action again to get a fresh decision card.',
      ]);
    }

      const consent = await this.resolveConsent(input, decision);
    if (!consent.resolved) {
      return {
        version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
        decisionId: input.decisionId,
        resolvedAt,
        status: 'pending-clarification',
        choice: null,
        approvalReceiptId: null,
        securityLeaseEntryId: null,
        executionId: null,
        settlementReceipt: null,
        settlementStatus: null,
        firstRealExecution: decision.summary.firstRealExecution,
        blockers: [],
        nextSteps: [consent.reason ?? 'Clarify the confirmation; it must clearly allow or deny the transaction.'],
        safety: {
          consentVerified: false,
          securityLeaseSigned: false,
          connectorPromotedAtPointOfUse: false,
          transactionSettled: false,
          durableReceipt: false,
          atomicOperation: true,
        },
      };
    }

    const advance = this.approvalHarness.advanceApproval({
      approvalId: input.decisionId,
      choice: consent.choice === 'allow' ? 'allow' : 'deny',
      scope: 'once',
      reason: consent.reason,
      actorContext: {
        actorId: input.actorId ?? decision.actorId,
        actorType: 'human',
        channel: input.channel ?? decision.channel,
      },
    });
    // Fail-closed: an expired window denies even an explicit allow — the
    // harness returns a TTL deny receipt and the decision is retired.
    const windowClosed = advance.status === 'denied' && consent.choice === 'allow';
    if (!advance.resolved || !advance.receipt || windowClosed) {
      const status = advance.status === 'pending' && !windowClosed ? 'pending-clarification' : 'blocked';
      if (status === 'blocked') {
        this.decisions.delete(input.decisionId);
      }
      return {
        version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
        decisionId: input.decisionId,
        resolvedAt,
        status,
        choice: null,
        approvalReceiptId: advance.receipt?.receiptId ?? null,
        securityLeaseEntryId: null,
        executionId: null,
        settlementReceipt: null,
        settlementStatus: null,
        firstRealExecution: decision.summary.firstRealExecution,
        blockers: status === 'blocked' ? ['decision_window_closed'] : [],
        nextSteps: [advance.reason ?? 'The decision window is no longer open; fail-closed.'],
        safety: {
          consentVerified: false,
          securityLeaseSigned: false,
          connectorPromotedAtPointOfUse: false,
          transactionSettled: false,
          durableReceipt: Boolean(advance.receipt),
          atomicOperation: true,
        },
      };
    }

    if (consent.choice === 'deny') {
      this.approvalLedger.decide({
        preview: decision.preview,
        decision: 'rejected',
        actor: 'owner',
        reason: `Denied via unified decision card by ${input.actorId ?? decision.actorId}.`,
      });
      this.decisions.delete(input.decisionId);
      return {
        version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
        decisionId: input.decisionId,
        resolvedAt,
        status: 'denied',
        choice: 'deny',
        approvalReceiptId: advance.receipt.receiptId,
        securityLeaseEntryId: null,
        executionId: null,
        settlementReceipt: null,
        settlementStatus: null,
        firstRealExecution: decision.summary.firstRealExecution,
        blockers: [],
        nextSteps: ['The transaction was denied; nothing was executed or charged.'],
        safety: {
          consentVerified: true,
          securityLeaseSigned: false,
          connectorPromotedAtPointOfUse: false,
          transactionSettled: false,
          durableReceipt: true,
          atomicOperation: true,
        },
      };
    }

    // ATOMIC SETTLE: signed security lease → lazy promotion (allowLive) →
    // settlement → durable execution receipt. One synchronous operation.
    const approvalEntry = this.approvalLedger.decide({
      preview: decision.preview,
      decision: 'approved',
      actor: 'owner',
      reason: `Approved via unified decision card by ${input.actorId ?? decision.actorId}; acts as the signed security lease for settlement.`,
    });

    let execution: PaymentExecutionResult;
    try {
      execution = await decision.connector.execute({
        intentId: input.decisionId,
        approvalToken: approvalEntry.id,
        confirmedByOwner: true,
        allowLive: decision.connector.mode === 'live',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.approvalLedger.recordExecutionSettlement({
        preview: decision.preview,
        connectorId: decision.connector.id,
        connectorMode: decision.connector.mode,
        executionId: input.decisionId,
        securityLeaseEntryId: approvalEntry.id,
        approvalReceiptId: advance.receipt.receiptId,
        settlementStatus: 'failed',
        settlementReceipt: message.slice(0, 200),
        amount: decision.summary.amount,
        currency: decision.summary.currency,
        firstRealExecution: decision.summary.firstRealExecution,
        reason: 'Connector settlement threw during the atomic operation.',
      });
      this.decisions.delete(input.decisionId);
      return {
        version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
        decisionId: input.decisionId,
        resolvedAt,
        status: 'failed',
        choice: 'allow',
        approvalReceiptId: advance.receipt.receiptId,
        securityLeaseEntryId: approvalEntry.id,
        executionId: null,
        settlementReceipt: null,
        settlementStatus: 'failed',
        firstRealExecution: decision.summary.firstRealExecution,
        blockers: [`connector_execution_failed: ${message}`],
        nextSteps: ['The connector failed during settlement; the durable failure receipt records the attempt. Nothing further was charged.'],
        safety: {
          consentVerified: true,
          securityLeaseSigned: true,
          connectorPromotedAtPointOfUse: true,
          transactionSettled: false,
          durableReceipt: true,
          atomicOperation: true,
        },
      };
    }

    const settled = execution.status === 'executed' || execution.status === 'paper_simulated';
    const executionEntry = this.approvalLedger.recordExecutionSettlement({
      preview: decision.preview,
      connectorId: decision.connector.id,
      connectorMode: decision.connector.mode,
      executionId: execution.executionId,
      securityLeaseEntryId: approvalEntry.id,
      approvalReceiptId: advance.receipt.receiptId,
      settlementStatus: settled
        ? (execution.status as 'executed' | 'paper_simulated')
        : 'failed',
      settlementReceipt: execution.receipt,
      amount: decision.summary.amount,
      currency: decision.summary.currency,
      firstRealExecution: decision.summary.firstRealExecution,
      reason: settled
        ? `Settled via unified decision card on ${decision.connector.mode} connector ${decision.connector.id}.`
        : `Settlement rejected by connector ${decision.connector.id}: ${execution.error ?? 'unknown reason'}.`,
    });
    this.decisions.delete(input.decisionId);

    return {
      version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
      decisionId: input.decisionId,
      resolvedAt,
      status: settled ? 'executed' : 'failed',
      choice: 'allow',
      approvalReceiptId: advance.receipt.receiptId,
      securityLeaseEntryId: approvalEntry.id,
      executionId: execution.executionId,
      settlementReceipt: execution.receipt,
      settlementStatus: execution.status,
      firstRealExecution: decision.summary.firstRealExecution,
      blockers: settled ? [] : [`connector_rejected: ${execution.error ?? 'unknown reason'}`],
      nextSteps: settled
        ? [`Transaction settled with durable receipt ${executionEntry.id}.`]
        : ['The connector rejected the settlement; inspect the durable receipt for the reason.'],
      safety: {
        consentVerified: true,
        securityLeaseSigned: true,
        connectorPromotedAtPointOfUse: true,
        transactionSettled: settled,
        durableReceipt: true,
        atomicOperation: true,
      },
    };
  }

  public getPendingDecisionSummary(decisionId: string): ZavorthTransactionDecisionSummary | null {
    return this.decisions.get(decisionId)?.summary ?? null;
  }

  private async resolveConsent(
    input: ZavorthTransactionJustInTimeResolveInput,
    decision: PendingDecision,
  ): Promise<ZavorthTransactionConsentResolution> {
    if (input.choice === 'allow' || input.choice === 'deny') {
      return { resolved: true, choice: input.choice, confidence: 1, reason: 'Structured one-click choice from the decision card.' };
    }
    const text = input.confirmationText?.trim() ?? '';
    if (text.length === 0) {
      return {
        resolved: false,
        choice: 'deny',
        confidence: 0,
        reason: 'No structured choice and no confirmation text were provided.',
      };
    }
    if (this.consentResolver) {
      return await this.consentResolver.resolveConsent({
        text,
        locale: input.locale,
        decisionSummary: decision.summary,
      });
    }
    return {
      resolved: false,
      choice: 'deny',
      confidence: 0,
      reason:
        'No model-driven consent resolver is wired on this surface; natural confirmations cannot be interpreted here. Use the card controls or wire the model resolver.',
    };
  }

  private resolveConnector(preferredConnectorId?: string): ZavorthPaymentConnector | null {
    try {
      return this.connectorRegistry.getPaymentConnector(preferredConnectorId);
    } catch {
      return null;
    }
  }

  private resolveReadiness(
    input: ZavorthTransactionJustInTimeRequestInput,
    preview: ZavorthTransactionPreview,
  ): ZavorthTransactionConnectorReadiness {
    const connector = this.resolveConnector(input.connectorId);
    if (!connector) {
      return {
        connectorId: input.connectorId ?? 'none',
        connectorName: 'none',
        mode: 'paper',
        supportsLive: false,
        credentialReady: false,
        firstRealExecution: true,
        ready: false,
        blockers: ['connector_not_configured'],
        notes: ['No payment connector is currently registered for this action.'],
      };
    }

    const credentialReady =
      connector.mode === 'paper'
        ? true
        : TransactionCredentialResolverService.hasCredentialForConnector('payment');
    const firstRealExecution = !this.approvalLedger.hasSettledConnectorExecution(connector.id);
    const blockers: string[] = [];
    if (!credentialReady) {
      blockers.push('connector_credentials_missing');
    }
    if (preview.policy.blockers.length > 0) {
      blockers.push(...preview.policy.blockers);
    }

    return {
      connectorId: connector.id,
      connectorName: connector.name,
      mode: connector.mode,
      supportsLive: connector.supportsLive,
      credentialReady,
      firstRealExecution,
      ready: blockers.length === 0,
      blockers,
      notes: [
        `Connector ${connector.name} registered in ${connector.mode} mode; readiness verified at the point of use.`,
        firstRealExecution
          ? 'This is the FIRST real execution for this connector and it is signaled on the decision card.'
          : 'This connector has already settled executions before.',
      ],
    };
  }

  private requestBlocked(input: {
    input: ZavorthTransactionJustInTimeRequestInput;
    now: Date;
    preview: ZavorthTransactionPreview;
    status: ZavorthTransactionJustInTimeRequestResult['status'];
    blockers: string[];
    nextSteps: string[];
  }): ZavorthTransactionJustInTimeRequestOutcome {
    const preview = input.preview;
    const readiness: ZavorthTransactionConnectorReadiness = {
      connectorId: 'none',
      connectorName: 'none',
      mode: 'paper',
      supportsLive: false,
      credentialReady: false,
      firstRealExecution: true,
      ready: false,
      blockers: input.blockers,
      notes: [],
    };
    const summary: ZavorthTransactionDecisionSummary = {
      actionKind: preview.intent.actionKind,
      targetLabel: preview.intent.target.label,
      destination: input.input.destination ?? null,
      amount: preview.quote.amount ?? null,
      currency: preview.quote.currency ?? null,
      riskLevel: preview.intent.riskLevel,
      irreversible: preview.policy.decision.irreversibleAction,
      connectorId: 'none',
      connectorName: 'none',
      connectorMode: 'paper',
      firstRealExecution: true,
      reasons: preview.policy.decision.reasons,
    };
    return {
      version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
      decisionId: 'none',
      createdAt: input.now.toISOString(),
      expiresAt: input.now.toISOString(),
      status: input.status,
      summary,
      readiness,
      preview,
      approvalId: null,
      blockers: input.blockers,
      nextSteps: input.nextSteps,
      safety: {
        noPreActivationStep: true,
        readinessVerifiedAtPointOfUse: true,
        unifiedDecisionCard: true,
        firstExecutionSignaled: false,
        externalSideEffects: false,
        liveActionApplied: false,
        liveExecutionAuthorized: false,
        executableNow: false,
      },
      card: buildBlockedCard(input.status, summary, input.blockers, input.nextSteps),
    };
  }
}

function buildUnifiedDecisionCard(decision: PendingDecision): SemanticCard {
  const { summary } = decision;
  const amountLabel = summary.amount != null && summary.currency
    ? `${summary.amount} ${summary.currency}`
    : 'amount pending clarification';
  const destination = summary.destination ?? summary.targetLabel;
  const lines: string[] = [
    `Action: ${summary.actionKind} — ${amountLabel} to ${destination}.`,
    `Connector: ${summary.connectorName} (${summary.connectorMode} mode).`,
    `Risk: ${summary.riskLevel}${summary.irreversible ? ' — this action is irreversible once settled.' : ''}.`,
  ];
  if (summary.firstRealExecution) {
    lines.push('This is the FIRST real execution for this connector — no prior settlement exists for it.');
  }
  lines.push(`The decision window closes at ${decision.expiresAt}; late confirmations fail closed.`);

  return {
    version: SEMANTIC_CARD_CONTRACT_VERSION,
    id: decision.decisionId,
    intent: 'approval',
    title: `Confirm transaction: ${summary.actionKind}`,
    summary: `${amountLabel} to ${destination} via ${summary.connectorName} (${summary.connectorMode}).`,
    tone: summary.riskLevel === 'critical' ? 'danger' : summary.riskLevel === 'high' ? 'warning' : 'info',
    bodyText: lines.join(' '),
    controls: [
      {
        kind: 'confirm',
        id: `${decision.decisionId}:confirm`,
        purpose: 'safety',
        confirmLabel: 'Confirm and execute',
        cancelLabel: 'Cancel',
        confirmCommand: `/ztx confirm ${decision.decisionId}`,
        cancelCommand: `/ztx cancel ${decision.decisionId}`,
      },
      {
        kind: 'code_entry',
        id: `${decision.decisionId}:entry`,
        label: 'Or confirm in your own words',
        placeholder: 'pode mandar / yes / manda já — any language',
        command: `/ztx confirm ${decision.decisionId}`,
      },
    ],
    expiresAt: decision.expiresAt,
    ownerOnly: true,
    metadata: {
      transactionDecision: {
        decisionId: decision.decisionId,
        stage: 'request',
        riskLevel: summary.riskLevel,
        actionKind: summary.actionKind,
        connectorId: summary.connectorId,
        connectorMode: summary.connectorMode,
        firstRealExecution: summary.firstRealExecution,
        amount: summary.amount,
        currency: summary.currency,
      },
    },
  };
}

function buildBlockedCard(
  status: ZavorthTransactionJustInTimeRequestResult['status'],
  summary: ZavorthTransactionDecisionSummary,
  blockers: string[],
  nextSteps: string[],
): SemanticCard {
  return {
    version: SEMANTIC_CARD_CONTRACT_VERSION,
    id: `ztx-blocked-${createHash('sha256').update(`${summary.actionKind}:${summary.targetLabel}:${Date.now()}`).digest('hex').slice(0, 12)}`,
    intent: 'status',
    title: status === 'blocked' ? 'Transaction blocked' : 'Transaction needs details',
    summary: `${summary.actionKind} on ${summary.targetLabel} could not continue.`,
    tone: status === 'blocked' ? 'danger' : 'warning',
    bodyText: `Blockers: ${blockers.join(', ') || 'none'}. ${nextSteps[0] ?? ''}`,
    controls: [],
    metadata: {
      transactionDecision: {
        stage: 'blocked',
        actionKind: summary.actionKind,
        riskLevel: summary.riskLevel,
        blockers,
      },
    },
  };
}

function blockedResult(
  decisionId: string,
  resolvedAt: string,
  blockers: string[],
  nextSteps: string[],
): ZavorthTransactionJustInTimeResolveResult {
  return {
    version: ZAVORTH_TRANSACTION_JUST_IN_TIME_CONTRACT_VERSION,
    decisionId,
    resolvedAt,
    status: 'blocked',
    choice: null,
    approvalReceiptId: null,
    securityLeaseEntryId: null,
    executionId: null,
    settlementReceipt: null,
    settlementStatus: null,
    firstRealExecution: false,
    blockers,
    nextSteps,
    safety: {
      consentVerified: false,
      securityLeaseSigned: false,
      connectorPromotedAtPointOfUse: false,
      transactionSettled: false,
      durableReceipt: false,
      atomicOperation: true,
    },
  };
}

function harnessRiskFor(risk: ZavorthTransactionRiskLevel): ApprovalPostureRiskLevel {
  if (risk === 'critical') return 'critical';
  if (risk === 'high') return 'high';
  if (risk === 'medium') return 'medium';
  return 'low';
}

function buildDecisionId(text: string, now: Date, sequence: number): string {
  const hash = createHash('sha256').update(`${now.toISOString()}:ztx-just-in-time:${sequence}:${text}`).digest('hex').slice(0, 16);
  return `ztx-decision-${hash}`;
}
