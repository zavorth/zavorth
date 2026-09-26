import { ZavorthTransactionConnectorRegistryService } from '../../../src/services/ZavorthTransactionConnectorRegistryService.js';
import type {
  ZavorthValueRailAdapter,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
} from '../../../src/contracts/ZavorthTransactionPlaneContract.js';
import { ZavorthTransactionPlanePolicyService } from '../../../src/services/ZavorthTransactionPlanePolicyService.js';

describe('ZavorthValueRailEngine (Phase 3)', () => {
  let registry: ZavorthTransactionConnectorRegistryService;
  let policyService: ZavorthTransactionPlanePolicyService;

  beforeEach(() => {
    registry = new ZavorthTransactionConnectorRegistryService();
    policyService = new ZavorthTransactionPlanePolicyService();
  });

  it('should register and discover pluggable value rail adapters dynamically', () => {
    const mockMcpRail: ZavorthValueRailAdapter = {
      id: 'rail.mcp.stripe',
      name: 'Stripe MCP Value Rail',
      railType: 'mcp',
      supportedActions: ['payment-submit', 'purchase-submit'],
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

    const foundForPayment = registry.findValueRailAdapterForAction('payment-submit');
    expect(foundForPayment).toBeDefined();
    expect(foundForPayment?.id).toBe('rail.mcp.stripe');
  });

  it('should execute value rail actions and generate cryptographic SHA-256 receipts', async () => {
    const mockPluginRail: ZavorthValueRailAdapter = {
      id: 'rail.plugin.pix',
      name: 'Instant Pix Settlement Rail',
      railType: 'plugin',
      supportedActions: ['asset-transfer'],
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
  });

  it('should allow authorized LLM execution while blocking unapproved LLM actions', () => {
    const unapprovedDecision = policyService.evaluate({
      actor: 'llm',
      actionKind: 'payment-submit',
      executionMode: 'live',
      approvalStatus: 'none',
      typedConnector: true,
      connectorTrusted: true,
      previewGenerated: true,
      ledgerEnabled: true,
    });

    expect(unapprovedDecision.allowed).toBe(false);
    expect(unapprovedDecision.llmDirectExecutionAllowed).toBe(false);
    expect(unapprovedDecision.blockers).toContain('llm_direct_transaction_execution_blocked');

    const approvedDecision = policyService.evaluate({
      actor: 'llm',
      actionKind: 'payment-submit',
      executionMode: 'live',
      approvalStatus: 'approved',
      typedConnector: true,
      connectorTrusted: true,
      previewGenerated: true,
      ledgerEnabled: true,
    });

    expect(approvedDecision.allowed).toBe(true);
    expect(approvedDecision.llmDirectExecutionAllowed).toBe(true);
    expect(approvedDecision.blockers).not.toContain('llm_direct_transaction_execution_blocked');
  });
});
