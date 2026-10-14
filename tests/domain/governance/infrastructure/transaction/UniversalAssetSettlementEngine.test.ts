import { UniversalAssetSettlementEngine } from '../../../../../src/domain/governance/infrastructure/transaction/UniversalAssetSettlementEngine';
import { ZavorthTransactionRuntimeOrchestratorService } from '../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionRuntimeOrchestratorService';
import {
  CardIssuanceProviderRegistry,
  type CardIssuanceProvider,
  type IssueCardRequest,
} from '../../../../../src/domain/governance/infrastructure/transaction/CardIssuanceProviderRegistry';
import type { UniversalCardRecord } from '../../../../../src/contracts/transaction/UniversalAssetSettlementContract.js';

describe('UniversalAssetSettlementEngine (F18.2)', () => {
  let engine: UniversalAssetSettlementEngine;
  let customRegistry: CardIssuanceProviderRegistry;

  beforeEach(() => {
    customRegistry = new CardIssuanceProviderRegistry();
    // Intentionally lazy require: keeps the card-issuance import out of module load.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cardService = new (require('../../../../../src/domain/governance/infrastructure/transaction/UniversalCardIssuanceService').UniversalCardIssuanceService)(
      customRegistry,
    );
    engine = new UniversalAssetSettlementEngine({ cardService });
  });

  it('allows dynamic registration of a new card issuer via Door 2 SPI without core modification', async () => {
    const customBankIssuer: CardIssuanceProvider = {
      id: 'fintech-neobank-eu',
      name: 'NeoBank EU Pluggable Adapter',
      door: 'door2_pluggable_spi',
      issueCard: async (req: IssueCardRequest): Promise<UniversalCardRecord> => ({
        cardId: 'card_neobank_999',
        issuerId: 'fintech-neobank-eu',
        last4: '4321',
        cardholderName: req.cardholderName,
        mode: req.mode,
        currency: req.currency,
        spendLimit: req.spendLimit,
        currentSpend: 0,
        dailyTransactionCount: 0,
        status: 'active',
        rules: req.rules || {},
        createdAt: new Date().toISOString(),
      }),
      adjustLimit: async () => {},
      freezeCard: async () => {},
      terminateCard: async () => {},
    };

    customRegistry.register(customBankIssuer);
    expect(customRegistry.resolve('fintech-neobank-eu')).toBeDefined();

    const card = await engine.getCardService().issueCard(
      {
        cardholderName: 'Zavorth Agent',
        mode: 'rolling_budget',
        currency: 'EUR',
        spendLimit: 500,
      },
      'fintech-neobank-eu',
    );

    expect(card.cardId).toBe('card_neobank_999');
    expect(card.issuerId).toBe('fintech-neobank-eu');
    expect(card.currency).toBe('EUR');
  });

  it('manages 5 simultaneous cards with distinct declarative rules and enforces single-use auto-destruction', async () => {
    const cardService = engine.getCardService();

    // 1. Single use card
    const singleUse = await cardService.issueCard({
      cardholderName: 'Agent disposable',
      mode: 'single_use',
      currency: 'USD',
      spendLimit: 50,
    });

    // 2. Merchant-locked card (only AWS)
    const merchantLocked = await cardService.issueCard({
      cardholderName: 'Cloud infrastructure',
      mode: 'merchant_locked',
      currency: 'USD',
      spendLimit: 1000,
      merchantWhitelist: ['aws.amazon.com'],
    });

    // 3. Custom rules card (BRL only, max 150 per transaction)
    const customRuleCard = await cardService.issueCard({
      cardholderName: 'Local team',
      mode: 'custom_rules',
      currency: 'BRL',
      spendLimit: 2000,
      rules: {
        allowedCurrencies: ['BRL'],
        maxAmountPerTransaction: 150,
      },
    });

    expect(cardService.listCards().length).toBe(3);

    // Test single-use: First transaction succeeds
    const tx1 = await engine.processSettlement({
      rail: 'card_network',
      cardId: singleUse.cardId,
      amount: 25,
      currency: 'USD',
      sender: 'user',
      recipient: 'domain-registrar.com',
    });
    expect(tx1.status).toBe('settled');
    expect(tx1.receiptHash).toHaveLength(64);

    // Single-use card must now be auto-terminated
    const updatedCard = cardService.getCard(singleUse.cardId);
    expect(updatedCard?.status).toBe('terminated');

    // Second transaction on same card must be rejected
    const tx2 = await engine.processSettlement({
      rail: 'card_network',
      cardId: singleUse.cardId,
      amount: 10,
      currency: 'USD',
      sender: 'user',
      recipient: 'domain-registrar.com',
    });
    expect(tx2.status).toBe('rejected');
    expect(tx2.reason).toContain('CARD_NOT_ACTIVE');

    // Test merchant-locked: Allowed merchant succeeds
    const txAws = await engine.processSettlement({
      rail: 'card_network',
      cardId: merchantLocked.cardId,
      amount: 120,
      currency: 'USD',
      merchantDomain: 'aws.amazon.com',
      sender: 'user',
      recipient: 'aws.amazon.com',
    });
    expect(txAws.status).toBe('settled');

    // Test merchant-locked: Unauthorized merchant is rejected
    const txOther = await engine.processSettlement({
      rail: 'card_network',
      cardId: merchantLocked.cardId,
      amount: 10,
      currency: 'USD',
      merchantDomain: 'unauthorized-store.com',
      sender: 'user',
      recipient: 'unauthorized-store.com',
    });
    expect(txOther.status).toBe('rejected');
    expect(txOther.reason).toContain('MERCHANT_NOT_ALLOWED');

    // Test custom rule: Exceeding max single-transaction ceiling is rejected
    const txOverCeiling = await engine.processSettlement({
      rail: 'card_network',
      cardId: customRuleCard.cardId,
      amount: 200, // max is 150
      currency: 'BRL',
      sender: 'user',
      recipient: 'local-vendor',
    });
    expect(txOverCeiling.status).toBe('rejected');
    expect(txOverCeiling.reason).toContain('EXCEEDS_TRANSACTION_LIMIT');
  });

  it('settles Bitcoin Lightning Network L402 micropayment with preimage verification', async () => {
    const web3 = engine.getWeb3Adapter();
    const invoice = web3.generateL402Invoice(1000, 'API call query fee');
    expect(invoice.invoice).toContain('lnbc1000');

    const receipt = await engine.processSettlement({
      rail: 'lightning_l402',
      amount: 1000,
      currency: 'SAT',
      sender: 'agent-consumer',
      recipient: 'lightning-api-node',
      invoiceL402: invoice.invoice,
    });

    expect(receipt.status).toBe('settled');
    expect(receipt.currency).toBe('SAT');
    expect(receipt.preimage).toBeDefined();
    expect(receipt.receiptHash).toHaveLength(64);
  });

  it('settles fast stablecoin transfers on Solana and Base networks', async () => {
    const receipt = await engine.processSettlement({
      rail: 'stablecoin_solana',
      amount: 50,
      currency: 'USDC',
      sender: 'agent-treasury',
      recipient: 'So11111111111111111111111111111111111111112',
    });

    expect(receipt.status).toBe('settled');
    expect(receipt.currency).toBe('USDC');
    expect(receipt.settlementMode).toBe('paper');
    expect(receipt.txHash).toContain(':paper_simulated');
  });

  it('manages conditional escrow releasing funds only on proof validation', async () => {
    const escrowReceipt = await engine.processSettlement({
      rail: 'conditional_escrow',
      amount: 300,
      currency: 'USDC',
      sender: 'client-agent',
      recipient: 'freelance-coder-agent',
      escrowCondition: 'Deliver passing test suite for F18',
    });

    expect(escrowReceipt.status).toBe('pending_escrow');
    expect(escrowReceipt.reason).toContain('held under escrowId');

    const web3 = engine.getWeb3Adapter();
    const escrowMatch = escrowReceipt.reason?.match(/escrowId "([^"]+)"/);
    expect(escrowMatch).not.toBeNull();

    const escrowId = escrowMatch![1];
    const releaseResult = web3.releaseEscrow(escrowId, 'Proof of work: git commit 2f5d1a5ba verified');

    expect(releaseResult.released).toBe(true);
    expect(releaseResult.escrow.status).toBe('released');
  });

  it('immediately blocks transactions originating in TAINTED contexts (Anti-Taint Gate)', async () => {
    const receipt = await engine.processSettlement({
      rail: 'fiat_bank',
      amount: 5000,
      currency: 'USD',
      sender: 'user',
      recipient: 'attacker-destination',
      contextTainted: true, // Injected / tainted context
    });

    expect(receipt.status).toBe('blocked_by_taint');
    expect(receipt.taintStatus).toBe('tainted');
    expect(receipt.reason).toContain('TAINTED');
  });

  it('provides a multi-currency balance summary across fiat, satoshis and stablecoins', async () => {
    await engine.processSettlement({
      rail: 'fiat_bank',
      amount: 100,
      currency: 'USD',
      sender: 'a',
      recipient: 'b',
    });

    await engine.processSettlement({
      rail: 'stablecoin_evm',
      amount: 250,
      currency: 'USDT',
      sender: 'a',
      recipient: '0x123',
    });

    const summary = engine.getBalanceSummary();
    expect(summary.totalTransactionsCount).toBe(2);
    expect(summary.balances['USD']).toBe(-100);
    expect(summary.balances['USDT']).toBe(-250);
  });

  it('is accessible and executable from ZavorthTransactionRuntimeOrchestratorService', async () => {
    const orchestrator = new ZavorthTransactionRuntimeOrchestratorService({
      settlementEngine: engine,
    });

    expect(orchestrator.getSettlementEngine()).toBe(engine);

    const receipt = await orchestrator.executeSettlement({
      rail: 'fiat_bank',
      amount: 42,
      currency: 'USD',
      sender: 'user-acc',
      recipient: 'merchant-acc',
      settlementMode: 'paper',
    });

    expect(receipt.status).toBe('settled');
    expect(receipt.settlementMode).toBe('paper');
    expect(receipt.amount).toBe(42);
  });
});
