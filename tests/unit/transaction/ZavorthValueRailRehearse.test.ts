import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import type {
  ZavorthValueRailAdapter,
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
} from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('ZavorthValueRail Rehearse Dry-Run Cycle (Phase 3.2.A)', () => {
  let registry: ZavorthTransactionConnectorRegistryService;

  beforeEach(() => {
    registry = new ZavorthTransactionConnectorRegistryService();
    registry.clearValueRailAdapters();
  });

  it('should mandate rehearse() simulation before execution and record both declared hint and real fee', async () => {
    let rehearseCalled = false;
    let executeCalled = false;

    const mockPixRail: ZavorthValueRailAdapter = {
      id: 'rail.plugin.pix.baas',
      name: 'BaaS Central Bank Pix Rail',
      railType: 'bank',
      supportedActions: ['payment-submit', 'asset-transfer'],
      declaredFeeHint: 0.10, // Ordering hint in manifest
      rehearse: async (intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> => {
        rehearseCalled = true;
        // Simulates DICT key lookup and network verification
        return {
          viable: true,
          estimatedFee: 0.05, // Real computed fee in dry-run
          feeCurrency: intent.currency,
          balanceSufficient: true,
          networkHealthy: true,
          simulatedAt: new Date().toISOString(),
          quoteId: 'quote-dict-pix-1234',
          estimatedSettlementMs: 1500,
        };
      },
      executeAction: async (input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> => {
        executeCalled = true;
        return {
          success: true,
          transactionId: 'e2e-pix-tx-9900',
          actionKind: input.actionKind,
          amount: input.amount,
          currency: input.currency,
          railType: 'bank',
          receiptHash: '',
          executedAt: new Date().toISOString(),
        };
      },
    };

    registry.registerValueRailAdapter(mockPixRail);

    const intent: ValueTransactionIntent = {
      actionKind: 'payment-submit',
      amount: 120.0,
      currency: 'BRL',
      recipient: 'store@merchant.com.br',
      bucketId: 'bucket.daily_expenses',
    };

    // 1. Direct dry-run rehearse simulation
    const rehearsal = await registry.rehearseValueRailAction(intent);
    expect(rehearseCalled).toBe(true);
    expect(rehearsal.viable).toBe(true);
    expect(rehearsal.balanceSufficient).toBe(true);
    expect(rehearsal.networkHealthy).toBe(true);
    expect(rehearsal.estimatedFee).toBe(0.05); // Real fee from DICT simulation
    expect(rehearsal.quoteId).toBe('quote-dict-pix-1234');

    // 2. Governed execution: runs rehearse check and signs both fees into receipt
    const executionResult = await registry.executeValueRailAction({
      actionKind: 'payment-submit',
      amount: 120.0,
      currency: 'BRL',
      recipient: 'store@merchant.com.br',
      bucketId: 'bucket.daily_expenses',
    });

    expect(executeCalled).toBe(true);
    expect(executionResult.success).toBe(true);
    expect(executionResult.declaredFeeHint).toBe(0.10); // Manifest hint
    expect(executionResult.realFee).toBe(0.05); // Real rehearse truth
    expect(executionResult.feeCurrency).toBe('BRL');
    expect(executionResult.rehearsalQuoteId).toBe('quote-dict-pix-1234');
    expect(executionResult.receiptHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('should abort execution and fail-closed if rehearse reports network unhealthiness', async () => {
    const mockCryptoRail: ZavorthValueRailAdapter = {
      id: 'rail.crypto.usdt',
      name: 'Self-Custody USDT Rail',
      railType: 'crypto',
      supportedActions: ['asset-transfer'],
      declaredFeeHint: 2.50,
      rehearse: async (intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> => ({
        viable: false,
        estimatedFee: 15.0,
        feeCurrency: intent.currency,
        balanceSufficient: true,
        networkHealthy: false, // Network congested / RPC node desynced
        simulatedAt: new Date().toISOString(),
        error: 'Network gas spike exceeds safety corridor; RPC node latency high.',
      }),
      executeAction: async (): Promise<ZavorthValueRailActionResult> => {
        throw new Error('Execute must never be reached when rehearsal reports unviable/unhealthy network');
      },
    };

    registry.registerValueRailAdapter(mockCryptoRail);

    const result = await registry.executeValueRailAction({
      actionKind: 'asset-transfer',
      amount: 500.0,
      currency: 'USDT',
      recipient: '0x71C...392B',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Network gas spike exceeds safety corridor');
    expect(result.transactionId).toContain('tx-rehearse-failed');
  });

  it('should support probeBalance for adapters providing balance probing', async () => {
    const mockPrepaidRail: ZavorthValueRailAdapter = {
      id: 'rail.card.prepaid',
      name: 'Prepaid Disposable Card Rail',
      railType: 'card',
      supportedActions: ['purchase-submit'],
      declaredFeeHint: 0.0,
      rehearse: async (intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> => ({
        viable: true,
        estimatedFee: 0.0,
        feeCurrency: intent.currency,
        balanceSufficient: true,
        networkHealthy: true,
        simulatedAt: new Date().toISOString(),
      }),
      executeAction: async (input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> => ({
        success: true,
        transactionId: 'tx-card-1',
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'card',
        receiptHash: '',
        executedAt: new Date().toISOString(),
      }),
      probeBalance: async () => ({
        balance: 1450.50,
        currency: 'USD',
        isStale: false,
        probedAt: new Date().toISOString(),
      }),
    };

    registry.registerValueRailAdapter(mockPrepaidRail);

    const adapter = registry.getValueRailAdapter('rail.card.prepaid');
    expect(adapter).toBeDefined();
    expect(adapter?.probeBalance).toBeDefined();

    const balanceProbe = await adapter?.probeBalance?.();
    expect(balanceProbe?.balance).toBe(1450.50);
    expect(balanceProbe?.currency).toBe('USD');
    expect(balanceProbe?.isStale).toBe(false);
  });
});
