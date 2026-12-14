import { createHash, randomUUID } from 'node:crypto';
import type {
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailActionResult,
  ZavorthValueRailType,
} from '../../../contracts/transaction/ZavorthTransactionPlaneContract.js';
import {
  SpendingBucketEvaluator,
  type BucketEvaluationResult,
  type SpendingBucketEvaluationOptions,
} from '../evaluator/SpendingBucketEvaluator.js';
import {
  UnifiedApprovalHarnessService,
  type HarnessPendingApprovalRecord,
} from '../../governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { ZavorthTransactionApprovalLedgerService } from '../../governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';
import { ZavorthTransactionConnectorRegistryService } from '../../governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import {
  ValueRailGrantService,
  getGlobalValueRailGrantService,
} from '../../governance/grants/ValueRailGrantService.js';
import { ValueHubI18n } from '../i18n/ValueHubI18n.js';
import type { DecisionService } from '../../decisions/application/DecisionService.js';
import { PluggablePaymentRailRegistry } from '../application/PluggablePaymentRailRegistry.js';

export interface ChatApprovalOption {
  readonly id: 'approve' | 'reject';
  readonly label: string;
}

export interface ChatApprovalEnvelope {
  readonly approvalId: string;
  readonly type: 'chat_approval_card';
  readonly title: string;
  readonly prompt: string;
  readonly intent: ValueTransactionIntent;
  readonly options: readonly ChatApprovalOption[];
  readonly auditSentences: readonly string[];
  readonly createdAt: string;
  readonly expiresAt?: string;
}

export interface ValueHubRoutingResult {
  readonly status: 'auto_approved' | 'approval_required' | 'blocked';
  readonly message: string;
  readonly envelope?: ChatApprovalEnvelope;
  readonly ledgerEntryId?: string;
  readonly receiptHash?: string;
  readonly auditSentences: readonly string[];
  readonly blockers?: readonly string[];
  readonly executionResult?: ZavorthValueRailActionResult;
}

export interface CounterProposalResult {
  readonly replanAction: 're_route_card' | 're_route_crypto' | 're_route_pix' | 'cancel_high_fee' | 'increase_limit' | 'unrecognized';
  readonly message: string;
  readonly updatedIntent?: ValueTransactionIntent;
  readonly newEnvelope?: ChatApprovalEnvelope;
  readonly cancelled?: boolean;
}

export interface ValueHubApprovalIntegrationOptions {
  readonly harnessService?: UnifiedApprovalHarnessService;
  readonly ledgerService?: ZavorthTransactionApprovalLedgerService;
  readonly connectorRegistry?: ZavorthTransactionConnectorRegistryService;
  readonly grantService?: ValueRailGrantService;
  readonly paymentRailRegistry?: PluggablePaymentRailRegistry;
  readonly decisionService?: DecisionService;
  readonly defaultLocale?: string;
}

export class ValueHubApprovalIntegrationService {
  private readonly harnessService: UnifiedApprovalHarnessService;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly connectorRegistry: ZavorthTransactionConnectorRegistryService;
  private readonly grantService: ValueRailGrantService;
  private readonly paymentRailRegistry: PluggablePaymentRailRegistry;
  private readonly decisionService?: DecisionService;
  private readonly pendingIntents = new Map<string, { intent: ValueTransactionIntent; bucket: unknown }>();
  private readonly defaultLocale: string;

  public constructor(options: ValueHubApprovalIntegrationOptions = {}) {
    this.harnessService = options.harnessService ?? new UnifiedApprovalHarnessService();
    this.ledgerService = options.ledgerService ?? new ZavorthTransactionApprovalLedgerService();
    this.connectorRegistry = options.connectorRegistry ?? new ZavorthTransactionConnectorRegistryService();
    this.grantService = options.grantService ?? (this.connectorRegistry.getGrantService?.() ?? getGlobalValueRailGrantService());
    this.paymentRailRegistry = options.paymentRailRegistry ?? new PluggablePaymentRailRegistry();
    this.decisionService = options.decisionService;
    this.defaultLocale = options.defaultLocale ?? 'en';
  }

  public getPaymentRailRegistry(): PluggablePaymentRailRegistry {
    return this.paymentRailRegistry;
  }

  public getDecisionService(): DecisionService | undefined {
    return this.decisionService;
  }

  public getGrantService(): ValueRailGrantService {
    return this.grantService;
  }

  /**
   * Evaluates a transaction intent against spending bucket rules and routes it
   * into either instant ledger liquidation (auto-approved) or interactive chat envelope.
   */
  public async evaluateAndRoute(
    intent: ValueTransactionIntent,
    bucket: unknown,
    options: SpendingBucketEvaluationOptions & { locale?: string } = {},
  ): Promise<ValueHubRoutingResult> {
    const locale = options.locale ?? this.defaultLocale;

    // 1. Deterministic evaluation of bucket rules
    const evalResult: BucketEvaluationResult = SpendingBucketEvaluator.evaluate(
      bucket,
      intent,
      options,
    );

    // 2. Blocked path
    if (!evalResult.allowed || evalResult.decision === 'block') {
      const isTainted = options.taintsDetected && options.taintsDetected.length > 0;
      const message = isTainted
        ? ValueHubI18n.t('valueHub.taint_blocked', {}, locale)
        : evalResult.auditSentences.join(' ');

      return {
        status: 'blocked',
        message,
        auditSentences: evalResult.auditSentences,
        blockers: evalResult.blockers,
      };
    }

    // 2b. Grant mandate validation if grant token is provided
    const grantToken = intent.grantToken ?? (typeof intent.metadata?.grantId === 'string' ? intent.metadata.grantId : undefined);
    if (grantToken) {
      const grant = this.grantService.resolveGrant(grantToken);
      if (!grant) {
        return {
          status: 'blocked',
          message: `Mandate grant "${grantToken}" was not found in registry.`,
          auditSentences: [`Mandate grant "${grantToken}" not found.`],
          blockers: ['grant_not_found'],
        };
      }
      const viability = this.grantService.checkGrantViability(grant, intent.amount, intent.currency);
      if (!viability.viable) {
        return {
          status: 'blocked',
          message: viability.error ?? `Mandate grant "${grantToken}" cannot authorize spend.`,
          auditSentences: [viability.error ?? `Mandate grant "${grantToken}" cannot authorize spend.`],
          blockers: ['grant_mandate_exhausted_or_inactive'],
        };
      }
    }

    // 3. Auto-approved path: purchases under autoApprovalThreshold
    if (evalResult.decision === 'allow' && !evalResult.requiresHumanApproval) {
      const preview = this.ledgerService.buildPreviewFromText({
        text: `Auto-approved spending of ${intent.amount} ${intent.currency} under bucket ${intent.bucketId ?? 'default'}`,
        kind: 'pay-bill',
        actionKind: intent.actionKind,
        targetKind: 'bill',
      });

      const ledgerEntry = this.ledgerService.decide({
        preview,
        actor: 'system',
        decision: 'approved',
        reason: 'Transaction is within deterministic bucket auto-approval limits',
      });

      // Execute on registered value rail adapter
      const executionResult = await this.connectorRegistry.executeValueRailAction({
        actionKind: intent.actionKind,
        amount: intent.amount,
        currency: intent.currency,
        recipient: intent.recipient,
        bucketId: intent.bucketId,
        mcc: intent.mcc,
        domainOrAddress: intent.domainOrAddress,
        description: intent.description,
        metadata: intent.metadata,
        grantToken: intent.grantToken,
      });

      const message = ValueHubI18n.t(
        'valueHub.auto_approved',
        {
          amount: intent.amount,
          currency: intent.currency,
          bucketId: intent.bucketId ?? 'default',
          receiptId: executionResult.receiptHash ? executionResult.receiptHash.slice(0, 8) : ledgerEntry.id.slice(0, 8),
        },
        locale,
      );

      return {
        status: 'auto_approved',
        message,
        ledgerEntryId: ledgerEntry.id,
        receiptHash: executionResult.receiptHash,
        auditSentences: evalResult.auditSentences,
        executionResult,
      };
    }

    // 4. Requires human approval: financial purchases above threshold are always critical risk
    const approvalId = `appr-val-${randomUUID().slice(0, 12)}`;
    const resolvedSessionId =
      typeof (intent as { sessionId?: unknown }).sessionId === 'string' &&
      String((intent as { sessionId?: unknown }).sessionId).trim().length > 0
        ? String((intent as { sessionId?: unknown }).sessionId).trim()
        : 'default-session';
    this.harnessService.registerPendingApproval({
      approvalId,
      actionName: `value-hub:${intent.actionKind}:${intent.bucketId ?? 'default'}`,
      sessionId: resolvedSessionId,
      riskLevel: 'critical',
    });

    this.pendingIntents.set(approvalId, { intent, bucket });

    const title = ValueHubI18n.t(
      'valueHub.approval_required_title',
      { description: intent.description ?? intent.actionKind },
      locale,
    );

    const prompt = ValueHubI18n.t(
      'valueHub.approval_prompt',
      {
        amount: intent.amount,
        currency: intent.currency,
        merchant: intent.domainOrAddress ?? intent.recipient,
      },
      locale,
    );

    const envelope: ChatApprovalEnvelope = {
      approvalId,
      type: 'chat_approval_card',
      title,
      prompt,
      intent,
      options: [
        { id: 'approve', label: ValueHubI18n.t('valueHub.btn_approve', {}, locale) },
        { id: 'reject', label: ValueHubI18n.t('valueHub.btn_reject', {}, locale) },
      ],
      auditSentences: evalResult.auditSentences,
      createdAt: new Date().toISOString(),
    };

    if (this.decisionService) {
      const orgId = (typeof intent.metadata?.orgId === 'string' ? intent.metadata.orgId : 'default') as never;
      const conversationId = (typeof intent.metadata?.conversationId === 'string'
        ? intent.metadata.conversationId
        : 'value-hub') as never;
      await this.decisionService
        .createAndPublishAsync(
          { orgId, userId: 'value-hub' as never, orgRole: 'admin' },
          {
            id: approvalId,
            conversationId,
            purpose: 'transaction',
            optionSource: 'constrained',
            title,
            description: prompt,
            questions: [
              {
                id: 'decision',
                question: prompt,
                isMultiSelect: false,
                options: envelope.options.map((opt) => ({
                  id: opt.id,
                  label: opt.label,
                })),
                allowWriteIn: false,
              },
            ],
            requestedBy: 'value-hub',
          },
        )
        .catch(() => undefined);
    }

    return {
      status: 'approval_required',
      message: `${title}: ${prompt}`,
      envelope,
      auditSentences: evalResult.auditSentences,
    };
  }

  /**
   * Advances a pending approval decision when the operator clicks [Aprovar] or [Recusar].
   */
  public async handleOperatorDecision(
    approvalId: string,
    decision: 'approve' | 'reject',
    options: { locale?: string } = {},
  ): Promise<{ resolved: boolean; status: 'approved' | 'denied'; message: string; executionResult?: ZavorthValueRailActionResult }> {
    const locale = options.locale ?? this.defaultLocale;
    const pendingData = this.pendingIntents.get(approvalId);

    const advanceResult = this.harnessService.advanceApproval({
      approvalId,
      choice: decision === 'approve' ? 'allow' : 'deny',
      scope: 'once',
      actorContext: {
        actorId: 'chat-operator',
        actorType: 'human',
        channel: 'chat',
      },
      reason: decision === 'approve' ? 'Approved by operator in chat' : 'Rejected by operator in chat',
    });

    if (decision === 'reject' || advanceResult.status === 'denied') {
      this.pendingIntents.delete(approvalId);
      const message = ValueHubI18n.t(
        'valueHub.decision_rejected',
        {
          amount: pendingData?.intent.amount ?? 0,
          currency: pendingData?.intent.currency ?? 'USD',
        },
        locale,
      );
      return { resolved: true, status: 'denied', message };
    }

    // If approved, execute funds movement via connector registry
    let executionResult: ZavorthValueRailActionResult | undefined;
    if (pendingData) {
      executionResult = await this.connectorRegistry.executeValueRailAction({
        actionKind: pendingData.intent.actionKind,
        amount: pendingData.intent.amount,
        currency: pendingData.intent.currency,
        recipient: pendingData.intent.recipient,
        bucketId: pendingData.intent.bucketId,
        mcc: pendingData.intent.mcc,
        domainOrAddress: pendingData.intent.domainOrAddress,
        description: pendingData.intent.description,
        metadata: pendingData.intent.metadata,
        grantToken: pendingData.intent.grantToken,
      });
      this.pendingIntents.delete(approvalId);
    }

    const message = ValueHubI18n.t(
      'valueHub.decision_approved',
      {
        amount: pendingData?.intent.amount ?? 0,
        currency: pendingData?.intent.currency ?? 'USD',
      },
      locale,
    );

    return {
      resolved: true,
      status: 'approved',
      message,
      executionResult,
    };
  }

  /**
   * Deterministically handles free-text natural counter-proposals in the chat.
   * e.g.: "use another card", "pay in USDT", "cancel if the fee is high", "raise the limit to 800".
   */
  public async handleCounterProposal(
    approvalId: string,
    rawText: string,
    options: {
      maxAcceptableFee?: number;
      rehearsalFee?: number;
      locale?: string;
    } = {},
  ): Promise<CounterProposalResult> {
    const locale = options.locale ?? this.defaultLocale;
    const pendingData = this.pendingIntents.get(approvalId);
    const normalized = rawText.trim().toLowerCase();

    // 1. High fee check / cancellation
    if (
      normalized.includes('taxa') ||
      normalized.includes('fee') ||
      normalized.includes('cancela') ||
      normalized.includes('cancel')
    ) {
      const maxFee = options.maxAcceptableFee ?? 2.0;
      const actualFee = options.rehearsalFee ?? 5.0;

      if (actualFee > maxFee || normalized.includes('cancela') || normalized.includes('cancel')) {
        this.harnessService.advanceApproval({
          approvalId,
          choice: 'deny',
          scope: 'once',
          actorContext: {
            actorId: 'chat-counter-proposal',
            actorType: 'human',
            channel: 'chat',
          },
          reason: 'Transaction cancelled by user due to fee constraints',
        });
        this.pendingIntents.delete(approvalId);

        return {
          replanAction: 'cancel_high_fee',
          cancelled: true,
          message: ValueHubI18n.t(
            'valueHub.replan_cancelled_high_fee',
            {
              fee: actualFee,
              feeCurrency: pendingData?.intent.currency ?? 'USD',
              maxFee,
            },
            locale,
          ),
        };
      }
    }

    // 2. Switch to alternate card rail
    if (
      normalized.includes('outro cart') ||
      normalized.includes('another card') ||
      normalized.includes('virtual card') ||
      normalized.includes('cartao virtual') ||
      normalized.includes('cartão virtual')
    ) {
      if (pendingData) {
        const updatedIntent: ValueTransactionIntent = {
          ...pendingData.intent,
          metadata: {
            ...pendingData.intent.metadata,
            preferredRail: 'card' as ZavorthValueRailType,
            routeSwitchedBy: 'counter-proposal-card',
          },
        };
        this.pendingIntents.set(approvalId, { intent: updatedIntent, bucket: pendingData.bucket });

        const message = ValueHubI18n.t(
          'valueHub.replan_card_switch',
          { rail: 'BaaIssuance Virtual Card' },
          locale,
        );

        return {
          replanAction: 're_route_card',
          updatedIntent,
          message,
        };
      }
    }

    // 3. Switch to Crypto / USDT
    if (
      normalized.includes('usdt') ||
      normalized.includes('crypto') ||
      normalized.includes('cripto')
    ) {
      if (pendingData) {
        const updatedIntent: ValueTransactionIntent = {
          ...pendingData.intent,
          currency: 'USDT',
          metadata: {
            ...pendingData.intent.metadata,
            preferredRail: 'crypto' as ZavorthValueRailType,
            routeSwitchedBy: 'counter-proposal-crypto',
          },
        };
        this.pendingIntents.set(approvalId, { intent: updatedIntent, bucket: pendingData.bucket });

        const message = ValueHubI18n.t(
          'valueHub.replan_crypto_switch',
          {},
          locale,
        );

        return {
          replanAction: 're_route_crypto',
          updatedIntent,
          message,
        };
      }
    }

    // 4. Switch to PIX
    if (normalized.includes('pix')) {
      if (pendingData) {
        const updatedIntent: ValueTransactionIntent = {
          ...pendingData.intent,
          currency: 'BRL',
          metadata: {
            ...pendingData.intent.metadata,
            preferredRail: 'pix' as ZavorthValueRailType,
            routeSwitchedBy: 'counter-proposal-pix',
          },
        };
        this.pendingIntents.set(approvalId, { intent: updatedIntent, bucket: pendingData.bucket });

        const message = ValueHubI18n.t(
          'valueHub.pix_copia_e_cola_title',
          { merchant: pendingData.intent.domainOrAddress ?? pendingData.intent.recipient ?? 'PIX' },
          locale,
        );

        return {
          replanAction: 're_route_pix',
          updatedIntent,
          message,
        };
      }
    }

    // 5. Increase / Adjust Limit
    const limitMatch = normalized.match(/(?:aumenta|increase|limite|limit)[^\d]*(\d+)/);
    if (limitMatch && limitMatch[1]) {
      const newLimit = parseInt(limitMatch[1], 10);
      const message = ValueHubI18n.t(
        'valueHub.limit_increased',
        {
          bucketId: pendingData?.intent.bucketId ?? 'default',
          newLimit,
          currency: pendingData?.intent.currency ?? 'USD',
        },
        locale,
      );

      return {
        replanAction: 'increase_limit',
        message,
      };
    }

    return {
      replanAction: 'unrecognized',
      message: 'Unrecognized counter-proposal instruction.',
    };
  }

  public getPendingIntent(approvalId: string): { intent: ValueTransactionIntent; bucket: unknown } | undefined {
    return this.pendingIntents.get(approvalId);
  }
}
