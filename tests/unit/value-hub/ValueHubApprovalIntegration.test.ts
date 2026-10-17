import { ValueHubApprovalIntegrationService } from '../../../src/domain/value-hub/chat/ValueHubApprovalIntegrationService.js';
import { UnifiedApprovalHarnessService } from '../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';
import { ValueHubI18n } from '../../../src/domain/value-hub/i18n/ValueHubI18n.js';
import type {
  SpendingBucket,
} from '../../../src/domain/value-hub/model/SpendingBucketRules.js';
import type {
  ValueTransactionIntent,
  ZavorthValueRailAdapter,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueRailRehearseResult,
} from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

class MockValueRailAdapter implements ZavorthValueRailAdapter {
  public readonly id = 'zavorth.rail.mock.test';
  public readonly name = 'Mock Test Rail';
  public readonly railType = 'card' as const;
  public readonly supportedActions = ['payment-submit', 'purchase-submit'] as const;
  public readonly declaredFeeHint = 0.5;

  public async rehearse(intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> {
    return {
      viable: true,
      estimatedFee: this.declaredFeeHint,
      feeCurrency: intent.currency,
      balanceSufficient: true,
      networkHealthy: true,
      simulatedAt: new Date().toISOString(),
      quoteId: 'quote-mock-123',
    };
  }

  public async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
    return {
      success: true,
      transactionId: `tx-mock-${Date.now()}`,
      actionKind: input.actionKind,
      amount: input.amount,
      currency: input.currency,
      railType: this.railType,
      receiptHash: 'mock-hash-64characterslongabcdef1234567890abcdef1234567890abcdef1234',
      executedAt: new Date().toISOString(),
      declaredFeeHint: this.declaredFeeHint,
      realFee: this.declaredFeeHint,
      feeCurrency: input.currency,
    };
  }
}

describe('ValueHubApprovalIntegrationService (Chat-First spend lifecycle)', () => {
  let harnessService: UnifiedApprovalHarnessService;
  let ledgerService: ZavorthTransactionApprovalLedgerService;
  let connectorRegistry: ZavorthTransactionConnectorRegistryService;
  let service: ValueHubApprovalIntegrationService;
  let sampleBucket: SpendingBucket;

  beforeEach(() => {
    ZavorthTransactionConnectorRegistryService.clearGlobalValueRailAdapters();
    harnessService = new UnifiedApprovalHarnessService();
    ledgerService = new ZavorthTransactionApprovalLedgerService();
    connectorRegistry = new ZavorthTransactionConnectorRegistryService();
    connectorRegistry.registerValueRailAdapter(new MockValueRailAdapter());

    service = new ValueHubApprovalIntegrationService({
      harnessService,
      ledgerService,
      connectorRegistry,
      defaultLocale: 'en',
    });

    sampleBucket = {
      id: 'dev-infra',
      name: 'Developer Infrastructure Bucket',
      description: 'Cloud compute, servers, domains and dev tools',
      allowances: {
        monthlyLimit: 1000,
        currency: 'USD',
        maxPerTransaction: 500,
        autoApprovalThreshold: 100, // < 100 is auto-approved, >= 100 requires approval
      },
      destinationGuardrails: {
        allowedDomains: ['aws.amazon.com', 'digitalocean.com', 'github.com'],
        blockedTaints: ['untrusted-channel', 'external-content'],
      },
    };
  });

  afterEach(() => {
    ZavorthTransactionConnectorRegistryService.clearGlobalValueRailAdapters();
  });

  describe('evaluateAndRoute()', () => {
    it('auto-approves purchases under autoApprovalThreshold and records in ledger', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 45, // under 100
        currency: 'USD',
        recipient: 'digitalocean.com',
        domainOrAddress: 'digitalocean.com',
        bucketId: 'dev-infra',
        description: 'Monthly VPS droplet',
      };

      const result = await service.evaluateAndRoute(intent, sampleBucket);

      expect(result.status).toBe('auto_approved');
      expect(result.ledgerEntryId).toBeDefined();
      expect(result.envelope).toBeUndefined();
      expect(result.message).toContain('auto-approved under bucket "dev-infra"');
      expect(result.auditSentences.length).toBeGreaterThan(0);
      expect(result.executionResult?.success).toBe(true);
    });

    it('requires human approval for purchases exceeding autoApprovalThreshold and emits ChatApprovalEnvelope', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 350, // above 100, within 500 cap
        currency: 'USD',
        recipient: 'aws.amazon.com',
        domainOrAddress: 'aws.amazon.com',
        bucketId: 'dev-infra',
        description: 'High memory GPU cluster',
      };

      const result = await service.evaluateAndRoute(intent, sampleBucket);

      expect(result.status).toBe('approval_required');
      expect(result.envelope).toBeDefined();
      expect(result.envelope?.approvalId).toMatch(/^appr-val-/);
      expect(result.envelope?.type).toBe('chat_approval_card');
      expect(result.envelope?.options).toEqual([
        { id: 'approve', label: 'Approve' },
        { id: 'reject', label: 'Reject' },
      ]);
      expect(result.envelope?.prompt).toContain('350 USD at aws.amazon.com');

      // Check registration in UnifiedApprovalHarnessService
      const pendingRecord = harnessService.getPendingApproval(result.envelope!.approvalId);
      expect(pendingRecord).toBeDefined();
      expect(pendingRecord?.actionName).toContain('dev-infra');
    });

    it('blocks transaction immediately when Sentinel taint is detected', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 25,
        currency: 'USD',
        recipient: 'aws.amazon.com',
        domainOrAddress: 'aws.amazon.com',
        bucketId: 'dev-infra',
      };

      const result = await service.evaluateAndRoute(intent, sampleBucket, {
        taintsDetected: ['untrusted-channel'],
      });

      expect(result.status).toBe('blocked');
      expect(result.message).toContain('TAINTED');
      expect(result.envelope).toBeUndefined();
    });
  });

  describe('handleOperatorDecision()', () => {
    it('executes transaction when operator approves via chat card', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 200,
        currency: 'USD',
        recipient: 'github.com',
        domainOrAddress: 'github.com',
        bucketId: 'dev-infra',
      };

      const routeResult = await service.evaluateAndRoute(intent, sampleBucket);
      const approvalId = routeResult.envelope!.approvalId;

      const decisionResult = await service.handleOperatorDecision(approvalId, 'approve');

      expect(decisionResult.resolved).toBe(true);
      expect(decisionResult.status).toBe('approved');
      expect(decisionResult.message).toContain('approved and dispatched');
      expect(decisionResult.executionResult?.success).toBe(true);
    });

    it('denies transaction when operator rejects via chat card', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 200,
        currency: 'USD',
        recipient: 'github.com',
        domainOrAddress: 'github.com',
        bucketId: 'dev-infra',
      };

      const routeResult = await service.evaluateAndRoute(intent, sampleBucket);
      const approvalId = routeResult.envelope!.approvalId;

      const decisionResult = await service.handleOperatorDecision(approvalId, 'reject');

      expect(decisionResult.resolved).toBe(true);
      expect(decisionResult.status).toBe('denied');
      expect(decisionResult.message).toContain('rejected by operator');
      expect(decisionResult.executionResult).toBeUndefined();
    });
  });

  describe('handleCounterProposal() (Chat-First Free-Text Replanning)', () => {
    let approvalId: string;

    beforeEach(async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 250,
        currency: 'USD',
        recipient: 'aws.amazon.com',
        domainOrAddress: 'aws.amazon.com',
        bucketId: 'dev-infra',
      };
      const result = await service.evaluateAndRoute(intent, sampleBucket);
      approvalId = result.envelope!.approvalId;
    });

    it('re-plans route when user requests alternate card ("usa outro cartão")', async () => {
      const replan = await service.handleCounterProposal(approvalId, 'usa outro cartão');

      expect(replan.replanAction).toBe('re_route_card');
      expect(replan.updatedIntent?.metadata?.preferredRail).toBe('card');
      expect(replan.message).toContain('switched to alternate card rail');
    });

    it('re-plans route when user requests crypto payment ("paga em USDT")', async () => {
      const replan = await service.handleCounterProposal(approvalId, 'paga em USDT');

      expect(replan.replanAction).toBe('re_route_crypto');
      expect(replan.updatedIntent?.currency).toBe('USDT');
      expect(replan.updatedIntent?.metadata?.preferredRail).toBe('crypto');
      expect(replan.message).toContain('switched to cryptocurrency settlement rail (USDT)');
    });

    it('cancels transaction when user specifies fee ceiling ("cancela se a taxa for alta")', async () => {
      const replan = await service.handleCounterProposal(approvalId, 'cancela se a taxa for alta', {
        maxAcceptableFee: 1.0,
        rehearsalFee: 3.5, // exceeds 1.0
      });

      expect(replan.replanAction).toBe('cancel_high_fee');
      expect(replan.cancelled).toBe(true);
      expect(replan.message).toContain('Transaction cancelled as requested');
    });

    it('handles limit adjustment request ("aumenta o limite pra 800")', async () => {
      const replan = await service.handleCounterProposal(approvalId, 'aumenta o limite pra 800');

      expect(replan.replanAction).toBe('increase_limit');
      expect(replan.message).toContain('Spending limit for bucket "dev-infra" updated to 800 USD');
    });
  });

  describe('ValueHubI18n Localization', () => {
    it('supports dynamic pt-BR localization without hardcoded strings in code', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 300,
        currency: 'USD',
        recipient: 'digitalocean.com',
        domainOrAddress: 'digitalocean.com',
        bucketId: 'dev-infra',
      };

      const result = await service.evaluateAndRoute(intent, sampleBucket, { locale: 'pt-BR' });

      expect(result.envelope?.options).toEqual([
        { id: 'approve', label: 'Aprovar' },
        { id: 'reject', label: 'Recusar' },
      ]);
      expect(result.envelope?.title).toContain('Aprovação Necessária');
      expect(result.envelope?.prompt).toContain('requer sua confirmação');
    });
  });
});
