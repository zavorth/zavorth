import { ZavorthTransactionConnectorRegistryService } from '../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService.js';
import type {
  ZavorthValueRailAdapter,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueTransactionIntent,
  ValueRailRehearseResult,
} from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';
import { ZavorthTransactionPlanePolicyService } from '../../../src/domain/governance/application/services/ZavorthTransactionPlanePolicyService.js';

describe('ZavorthValueRailEngine (Phase 3.2)', () => {
  let registry: ZavorthTransactionConnectorRegistryService;
  let policyService: ZavorthTransactionPlanePolicyService;

  beforeEach(() => {
    registry = new ZavorthTransactionConnectorRegistryService();
    registry.clearValueRailAdapters();
    policyService = new ZavorthTransactionPlanePolicyService();
  });

  it('should register and discover pluggable value rail adapters dynamically', () => {
    const mockMcpRail: ZavorthValueRailAdapter = {
      id: 'rail.mcp.stripe',
      name: 'Stripe MCP Value Rail',
      railType: 'mcp',
      supportedActions: ['payment-submit', 'purchase-submit'],
      declaredFeeHint: 0.35,
      rehearse: async (intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> => ({
        viable: true,
        estimatedFee: 0.35,
        feeCurrency: intent.currency,
        balanceSufficient: true,
        networkHealthy: true,
        simulatedAt: new Date().toISOString(),
      }),
      executeAction: async (input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> => ({
        success: true,
        transactionId: `tx-mcp-${Date.now()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'mcp',
        receiptHash: '',
        executedAt: new Date().toISOString(),
      }),
    };

    registry.registerValueRailAdapter(mockMcpRail);

    const foundById = registry.getValueRailAdapter('rail.mcp.stripe');
    expect(foundById).toBeDefined();
    expect(foundById?.name).toBe('Stripe MCP Value Rail');
    expect(foundById?.declaredFeeHint).toBe(0.35);

    const foundForPayment = registry.findValueRailAdapterForAction('payment-submit');
    expect(foundForPayment).toBeDefined();
    expect(foundForPayment?.id).toBe('rail.mcp.stripe');
  });

  it('should execute dry-run rehearse simulation without moving funds', async () => {
    const mockMcpRail: ZavorthValueRailAdapter = {
      id: 'rail.mcp.rehearse-test',
      name: 'Rehearsal Test Rail',
      railType: 'mcp',
      supportedActions: ['payment-submit'],
      declaredFeeHint: 0.50,
      rehearse: async (intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> => ({
        viable: intent.amount <= 1000,
        estimatedFee: 0.42,
        feeCurrency: intent.currency,
        balanceSufficient: intent.amount <= 1000,
        networkHealthy: true,
        simulatedAt: new Date().toISOString(),
        quoteId: 'quote-sim-9988',
      }),
      executeAction: async (input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> => ({
        success: true,
        transactionId: 'tx-exec-1',
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'mcp',
        receiptHash: '',
        executedAt: new Date().toISOString(),
      }),
    };

    registry.registerValueRailAdapter(mockMcpRail);

    const simulation = await registry.rehearseValueRailAction({
      actionKind: 'payment-submit',
      amount: 250.0,
      currency: 'USD',
      recipient: 'api-vendor@service.net',
    });

    expect(simulation.viable).toBe(true);
    expect(simulation.balanceSufficient).toBe(true);
    expect(simulation.networkHealthy).toBe(true);
    expect(simulation.estimatedFee).toBe(0.42);
    expect(simulation.quoteId).toBe('quote-sim-9988');
  });

  it('should execute value rail actions and record rehearsal fee and cryptographic SHA-256 receipt', async () => {
    const mockPluginRail: ZavorthValueRailAdapter = {
      id: 'rail.plugin.pix',
      name: 'Instant Pix Settlement Rail',
      railType: 'plugin',
      supportedActions: ['asset-transfer'],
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
        transactionId: 'tx-pix-12345',
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'plugin',
        receiptHash: '',
        executedAt: new Date().toISOString(),
      }),
    };

    registry.registerValueRailAdapter(mockPluginRail);

    const result = await registry.executeValueRailAction({
      actionKind: 'asset-transfer',
      amount: 150.0,
      currency: 'BRL',
      recipient: 'merchant-pix-key@bank.org',
      approvalToken: 'appr-token-xyz',
    });

    expect(result.success).toBe(true);
    expect(result.transactionId).toBe('tx-pix-12345');
    expect(result.receiptHash).toBeDefined();
    expect(result.receiptHash).toMatch(/^[0-9a-f]{64}$/); // Valid 64-char SHA-256
    expect(result.realFee).toBe(0.0);
  });

  it('should fail-closed during execution if rehearse simulation detects insufficient balance', async () => {
    const mockUnfundedRail: ZavorthValueRailAdapter = {
      id: 'rail.plugin.unfunded',
      name: 'Unfunded Rail',
      railType: 'plugin',
      supportedActions: ['purchase-submit'],
      declaredFeeHint: 1.0,
      rehearse: async (intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> => ({
        viable: false,
        estimatedFee: 1.0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt: new Date().toISOString(),
        error: 'Insufficient account balance for requested settlement.',
      }),
      executeAction: async (input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> => ({
        success: true,
        transactionId: 'should-never-execute',
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: 'plugin',
        receiptHash: '',
        executedAt: new Date().toISOString(),
      }),
    };

    registry.registerValueRailAdapter(mockUnfundedRail);

    const result = await registry.executeValueRailAction({
      actionKind: 'purchase-submit',
      amount: 50000.0,
      currency: 'USD',
      recipient: 'merchant-luxury@store.com',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Insufficient account balance');
    expect(result.transactionId).toContain('tx-rehearse-failed');
  });

  it('should enforce invariant: direct LLM execution is blocked, while human-approved runtime execution is allowed', () => {
    const unapprovedDecision = policyService.evaluate({
      actor: 'llm',
      actionKind: 'payment-submit',
      executionMode: 'live',
      approvalStatus: 'approved',
      typedConnector: true,
      connectorTrusted: true,
      previewGenerated: true,
      ledgerEnabled: true,
    });

    expect(unapprovedDecision.allowed).toBe(false);
    expect(unapprovedDecision.llmDirectExecutionAllowed).toBe(false);
    expect(unapprovedDecision.blockers).toContain('llm_direct_transaction_execution_blocked');

    const approvedDecision = policyService.evaluate({
      actor: 'zavorth-runtime',
      actionKind: 'payment-submit',
      executionMode: 'live',
      approvalStatus: 'approved',
      typedConnector: true,
      connectorTrusted: true,
      previewGenerated: true,
      ledgerEnabled: true,
    });

    expect(approvedDecision.allowed).toBe(true);
    expect(approvedDecision.blockers).toHaveLength(0);
  });
});
