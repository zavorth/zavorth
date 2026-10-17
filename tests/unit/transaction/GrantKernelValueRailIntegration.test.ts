import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  ValueRailGrantService,
  resetGlobalValueRailGrantService,
} from '../../../src/domain/governance/grants/ValueRailGrantService.js';
import {
  createGrant,
  revokeGrant,
  isGrantActive,
  isSpendCeilingReached,
  type GovernedGrant,
} from '../../../src/domain/governance/grants/GrantKernel.js';
import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import { ValueHubApprovalIntegrationService } from '../../../src/domain/value-hub/chat/ValueHubApprovalIntegrationService.js';
import { ZavorthTransactionApprovalLedgerService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionApprovalLedgerService.js';
import type {
  ZavorthValueRailAdapter,
  ValueTransactionIntent,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueRailRehearseResult,
} from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('GrantKernel Value Rail Integration (Phase 3.2.D)', () => {
  let tmpDir: string;
  let ledgerPath: string;
  let grantService: ValueRailGrantService;
  let ledgerService: ZavorthTransactionApprovalLedgerService;
  let registry: ZavorthTransactionConnectorRegistryService;

  class MockRailAdapter implements ZavorthValueRailAdapter {
    public readonly id = 'zavorth.rail.mock.test';
    public readonly name = 'Mock Test Value Rail';
    public readonly railType = 'card' as const;
    public readonly supportedActions = ['payment-submit', 'purchase-submit'] as const;
    public readonly declaredFeeHint = 0.5;

    public executionCount = 0;
    public shouldFail = false;

    public async rehearse(intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> {
      return {
        viable: !this.shouldFail,
        estimatedFee: this.declaredFeeHint,
        feeCurrency: intent.currency,
        balanceSufficient: true,
        networkHealthy: true,
        simulatedAt: new Date().toISOString(),
        quoteId: 'quote-mock-1',
      };
    }

    public async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
      if (this.shouldFail) {
        return {
          success: false,
          transactionId: 'tx-fail-mock',
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType: this.railType,
          receiptHash: '',
          executedAt: new Date().toISOString(),
          error: 'Simulated adapter outage',
        };
      }

      this.executionCount += 1;
      return {
        success: true,
        transactionId: `tx-mock-${this.executionCount}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: 'mock-receipt-hash',
        executedAt: new Date().toISOString(),
      };
    }
  }

  let mockAdapter: MockRailAdapter;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grant-kernel-value-rail-test-'));
    ledgerPath = path.join(tmpDir, 'test-ledger.jsonl');
    resetGlobalValueRailGrantService();

    grantService = new ValueRailGrantService();
    ledgerService = new ZavorthTransactionApprovalLedgerService({ ledgerFile: ledgerPath });
    registry = new ZavorthTransactionConnectorRegistryService({ grantService });

    mockAdapter = new MockRailAdapter();
    registry.registerValueRailAdapter(mockAdapter);
  });

  afterEach(() => {
    resetGlobalValueRailGrantService();
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  describe('ValueRailGrantService pure lifecycle & multi-currency', () => {
    it('creates active multi-currency grants with ISO budgets', () => {
      const grantBrl = grantService.createValueRailGrant({
        grantId: 'grant-brl-100',
        principal: 'agent-run-1',
        capability: 'rail:pix',
        budget: { limitAmount: 500, currency: 'BRL', maxOperations: 3 },
      });

      expect(grantBrl.grantId).toBe('grant-brl-100');
      expect(grantBrl.domain).toBe('value-rail');
      expect(grantBrl.budget.currency).toBe('BRL');
      expect(grantBrl.budget.limitAmount).toBe(500);
      expect(grantBrl.budget.usedAmount).toBe(0);
      expect(grantBrl.budget.maxOperations).toBe(3);
      expect(grantBrl.status).toBe('active');
      expect(isGrantActive(grantBrl)).toBe(true);

      const grantUsdt = grantService.createValueRailGrant({
        grantId: 'grant-usdt-200',
        principal: 'agent-run-1',
        capability: 'rail:crypto',
        budget: { limitAmount: 200, currency: 'USDT' },
      });

      expect(grantUsdt.budget.currency).toBe('USDT');
      expect(grantUsdt.status).toBe('active');
    });

    it('rejects currency mismatch between grant budget and transaction request', () => {
      const grant = grantService.createValueRailGrant({
        grantId: 'grant-usd-only',
        principal: 'agent-run-1',
        budget: { limitAmount: 1000, currency: 'USD' },
      });

      const checkBrl = grantService.checkGrantViability(grant, 100, 'BRL');
      expect(checkBrl.viable).toBe(false);
      expect(checkBrl.error).toContain('Grant currency mismatch');

      const checkUsd = grantService.checkGrantViability(grant, 100, 'USD');
      expect(checkUsd.viable).toBe(true);
    });

    it('rejects transaction when spend ceiling is exceeded', () => {
      const grant = grantService.createValueRailGrant({
        grantId: 'grant-cap-50',
        principal: 'agent-run-1',
        budget: { limitAmount: 50, currency: 'USD' },
      });

      const checkOver = grantService.checkGrantViability(grant, 51, 'USD');
      expect(checkOver.viable).toBe(false);
      expect(checkOver.error).toContain('Grant spend ceiling exceeded');

      const checkFit = grantService.checkGrantViability(grant, 50, 'USD');
      expect(checkFit.viable).toBe(true);
    });

    it('transitions to exhausted when consumed up to limitAmount', () => {
      const grant = grantService.createValueRailGrant({
        grantId: 'grant-consume-test',
        principal: 'agent-run-1',
        budget: { limitAmount: 100, currency: 'USD' },
      });

      const step1 = grantService.consumeGrant('grant-consume-test', 60);
      expect(step1.status).toBe('active');
      expect(step1.budget.usedAmount).toBe(60);
      expect(isSpendCeilingReached(step1)).toBe(false);

      const step2 = grantService.consumeGrant('grant-consume-test', 40);
      expect(step2.status).toBe('exhausted');
      expect(step2.budget.usedAmount).toBe(100);
      expect(isSpendCeilingReached(step2)).toBe(true);

      const checkExhausted = grantService.checkGrantViability(step2, 1, 'USD');
      expect(checkExhausted.viable).toBe(false);
      expect(checkExhausted.error).toContain('is exhausted');
    });

    it('transitions to exhausted when consumed up to maxOperations', () => {
      const grant = grantService.createValueRailGrant({
        grantId: 'grant-ops-test',
        principal: 'agent-run-1',
        budget: { limitAmount: 1000, currency: 'USD', maxOperations: 2 },
      });

      grantService.consumeGrant('grant-ops-test', 10);
      const grantAfterOp1 = grantService.getGrant('grant-ops-test')!;
      expect(grantAfterOp1.status).toBe('active');
      expect(grantAfterOp1.budget.usedOperations).toBe(1);

      grantService.consumeGrant('grant-ops-test', 10);
      const grantAfterOp2 = grantService.getGrant('grant-ops-test')!;
      expect(grantAfterOp2.status).toBe('exhausted');
      expect(grantAfterOp2.budget.usedOperations).toBe(2);

      const checkExhausted = grantService.checkGrantViability(grantAfterOp2, 5, 'USD');
      expect(checkExhausted.viable).toBe(false);
      expect(checkExhausted.error).toContain('is exhausted');
    });

    it('rejects revoked grant with mandatory audit reason', () => {
      grantService.createValueRailGrant({
        grantId: 'grant-revoke-test',
        principal: 'agent-run-1',
        budget: { limitAmount: 100, currency: 'USD' },
      });

      const revoked = grantService.revokeGrant('grant-revoke-test', 'Compromised subagent token');
      expect(revoked.status).toBe('revoked');
      expect(revoked.revocationReason).toBe('Compromised subagent token');

      const check = grantService.checkGrantViability(revoked, 10, 'USD');
      expect(check.viable).toBe(false);
      expect(check.error).toContain('has been revoked (Compromised subagent token)');
    });
  });

  describe('ZavorthTransactionConnectorRegistryService Grant wiring', () => {
    it('rejects rehearsal when grantToken references a revoked or exhausted grant', async () => {
      const grant = grantService.createValueRailGrant({
        grantId: 'grant-revoked-reh',
        principal: 'agent-run-1',
        budget: { limitAmount: 100, currency: 'USD' },
      });
      grantService.revokeGrant('grant-revoked-reh', 'Suspicious activity detected');

      const rehearseResult = await registry.rehearseValueRailAction({
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USD',
        recipient: 'stripe.com',
        grantToken: 'grant-revoked-reh',
      });

      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('has been revoked');
    });

    it('rejects rehearsal when grantToken is not found in registry', async () => {
      const rehearseResult = await registry.rehearseValueRailAction({
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USD',
        recipient: 'stripe.com',
        grantToken: 'non-existent-grant-id',
      });

      expect(rehearseResult.viable).toBe(false);
      expect(rehearseResult.error).toContain('not found in registry');
    });

    it('executes action and atomically deducts grant funds on success', async () => {
      grantService.createValueRailGrant({
        grantId: 'grant-exec-deduct',
        principal: 'agent-run-1',
        budget: { limitAmount: 100, currency: 'USD', maxOperations: 3 },
      });

      const result = await registry.executeValueRailAction({
        actionKind: 'payment-submit',
        amount: 40,
        currency: 'USD',
        recipient: 'api.openai.com',
        grantToken: 'grant-exec-deduct',
      });

      expect(result.success).toBe(true);
      expect(result.receiptHash).toBeTruthy();

      const updatedGrant = grantService.getGrant('grant-exec-deduct')!;
      expect(updatedGrant.budget.usedAmount).toBe(40);
      expect(updatedGrant.budget.usedOperations).toBe(1);
      expect(updatedGrant.status).toBe('active');

      // Second spend of 60 hits 100 limit -> transitions to exhausted
      const result2 = await registry.executeValueRailAction({
        actionKind: 'payment-submit',
        amount: 60,
        currency: 'USD',
        recipient: 'api.anthropic.com',
        grantToken: 'grant-exec-deduct',
      });

      expect(result2.success).toBe(true);
      const exhaustedGrant = grantService.getGrant('grant-exec-deduct')!;
      expect(exhaustedGrant.budget.usedAmount).toBe(100);
      expect(exhaustedGrant.status).toBe('exhausted');

      // Third spend is blocked because grant is now exhausted
      const result3 = await registry.executeValueRailAction({
        actionKind: 'payment-submit',
        amount: 5,
        currency: 'USD',
        recipient: 'api.groq.com',
        grantToken: 'grant-exec-deduct',
      });

      expect(result3.success).toBe(false);
      expect(result3.error).toContain('is exhausted');
    });

    it('does NOT deduct grant funds if adapter execution fails', async () => {
      grantService.createValueRailGrant({
        grantId: 'grant-fail-safe',
        principal: 'agent-run-1',
        budget: { limitAmount: 100, currency: 'USD' },
      });

      mockAdapter.shouldFail = true;

      const result = await registry.executeValueRailAction(
        {
          actionKind: 'payment-submit',
          amount: 50,
          currency: 'USD',
          recipient: 'broken-endpoint.com',
          grantToken: 'grant-fail-safe',
        },
        { skipRehearsal: true },
      );

      expect(result.success).toBe(false);
      const preservedGrant = grantService.getGrant('grant-fail-safe')!;
      expect(preservedGrant.budget.usedAmount).toBe(0);
      expect(preservedGrant.budget.usedOperations ?? 0).toBe(0);
      expect(preservedGrant.status).toBe('active');
    });
  });

  describe('ValueHubApprovalIntegrationService Grant Enforcement', () => {
    it('blocks intent in evaluateAndRoute when grant mandate is exhausted or revoked', async () => {
      const service = new ValueHubApprovalIntegrationService({
        grantService,
        ledgerService,
        connectorRegistry: registry,
      });

      grantService.createValueRailGrant({
        grantId: 'grant-chat-exhausted',
        principal: 'chat-agent',
        budget: { limitAmount: 10, currency: 'USD' },
      });
      grantService.consumeGrant('grant-chat-exhausted', 10); // Fully consume

      const sampleBucket = {
        id: 'infra',
        name: 'Infrastructure Bucket',
        description: 'Cloud compute and servers',
        allowances: {
          monthlyLimit: 1000,
          currency: 'USD',
          maxPerTransaction: 500,
          autoApprovalThreshold: 20,
        },
        destinationGuardrails: {
          allowedDomains: ['aws.amazon.com', 'github.com'],
        },
      };

      const routingResult = await service.evaluateAndRoute(
        {
          actionKind: 'payment-submit',
          amount: 5,
          currency: 'USD',
          recipient: 'aws.amazon.com',
          domainOrAddress: 'aws.amazon.com',
          grantToken: 'grant-chat-exhausted',
        },
        sampleBucket,
      );

      expect(routingResult.status).toBe('blocked');
      expect(routingResult.blockers).toContain('grant_mandate_exhausted_or_inactive');
      expect(routingResult.message).toContain('is exhausted');
    });

    it('auto-approves within threshold and consumes grant mandate atomically', async () => {
      const service = new ValueHubApprovalIntegrationService({
        grantService,
        ledgerService,
        connectorRegistry: registry,
      });

      grantService.createValueRailGrant({
        grantId: 'grant-chat-auto',
        principal: 'chat-agent',
        budget: { limitAmount: 100, currency: 'USD' },
      });

      const sampleBucket = {
        id: 'developer_tools',
        name: 'Developer Tools Bucket',
        description: 'Dev tools and hosting',
        allowances: {
          monthlyLimit: 1000,
          currency: 'USD',
          maxPerTransaction: 500,
          autoApprovalThreshold: 50,
        },
        destinationGuardrails: {
          allowedDomains: ['github.com'],
        },
      };

      const routingResult = await service.evaluateAndRoute(
        {
          actionKind: 'payment-submit',
          amount: 15,
          currency: 'USD',
          recipient: 'github.com',
          domainOrAddress: 'github.com',
          grantToken: 'grant-chat-auto',
        },
        sampleBucket,
      );

      expect(routingResult.status).toBe('auto_approved');
      expect(routingResult.receiptHash).toBeTruthy();

      const updated = grantService.getGrant('grant-chat-auto')!;
      expect(updated.budget.usedAmount).toBe(15);
      expect(updated.status).toBe('active');
    });
  });
});
