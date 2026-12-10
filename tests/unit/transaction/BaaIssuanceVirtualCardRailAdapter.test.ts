import { BaaIssuanceVirtualCardRailAdapter } from '../../../src/domain/governance/infrastructure/transaction/adapters/BaaIssuanceVirtualCardRailAdapter.js';
import { DisposableVirtualCardService } from '../../../src/domain/governance/infrastructure/transaction/DisposableVirtualCardService.js';
import { AgentContextTaintTracker } from '../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ValueTransactionIntent } from '../../../src/contracts/transaction/ZavorthTransactionPlaneContract.js';

describe('BaaIssuanceVirtualCardRailAdapter', () => {
  let taintTracker: AgentContextTaintTracker;
  let cardService: DisposableVirtualCardService;
  let adapter: BaaIssuanceVirtualCardRailAdapter;

  beforeEach(() => {
    taintTracker = new AgentContextTaintTracker();
    cardService = new DisposableVirtualCardService({ taintTracker });
    adapter = new BaaIssuanceVirtualCardRailAdapter({
      cardService,
      taintTracker,
      declaredFeeHint: 0.25,
      maxPerTransactionLimit: 1000,
    });
  });

  describe('rehearse()', () => {
    it('returns viable simulation for valid intent within limit', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 250,
        currency: 'USD',
        recipient: 'stripe.com',
        domainOrAddress: 'api.stripe.com',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(true);
      expect(result.balanceSufficient).toBe(true);
      expect(result.networkHealthy).toBe(true);
      expect(result.estimatedFee).toBe(0.25);
      expect(result.quoteId).toBeDefined();
    });

    it('rejects rehearsal if session context is tainted by Sentinel', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'malicious-prompt',
        reason: 'Injection payload detected in prompt context',
        timestamp: new Date().toISOString(),
      });

      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USD',
        recipient: 'aws.amazon.com',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(false);
      expect(result.balanceSufficient).toBe(false);
      expect(result.error).toContain('TAINTED');
    });

    it('rejects rehearsal when amount exceeds card transaction ceiling', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'purchase-submit',
        amount: 2500, // exceeds maxPerTransactionLimit: 1000
        currency: 'USD',
        recipient: 'apple.com',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(false);
      expect(result.error).toContain('exceeds card ceiling');
    });

    it('rejects rehearsal when recipient / merchant domain is missing', async () => {
      const intent: ValueTransactionIntent = {
        actionKind: 'payment-submit',
        amount: 100,
        currency: 'USD',
        recipient: '',
        domainOrAddress: '',
      };

      const result = await adapter.rehearse(intent);

      expect(result.viable).toBe(false);
      expect(result.error).toContain('Missing merchant domain');
    });
  });

  describe('executeAction() & Burn-After-Spend Lifecycle', () => {
    it('successfully issues single-use virtual card and executes checkout with burn-after-spend', async () => {
      const result = await adapter.executeAction({
        actionKind: 'payment-submit',
        amount: 120,
        currency: 'USD',
        recipient: 'github.com',
        domainOrAddress: 'github.com',
        description: 'GitHub Copilot Enterprise subscription',
      });

      expect(result.success).toBe(true);
      expect(result.amount).toBe(120);
      expect(result.currency).toBe('USD');
      expect(result.railType).toBe('card');
      expect(result.receiptHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.transactionId).toMatch(/^tx-/);
    });

    it('fails closed when session is tainted during execution', async () => {
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'prompt-injection',
        reason: 'Untrusted input taint',
        timestamp: new Date().toISOString(),
      });

      const result = await adapter.executeAction({
        actionKind: 'payment-submit',
        amount: 50,
        currency: 'USD',
        recipient: 'digitalocean.com',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('TAINTED');
    });

    it('enforces burn-after-spend: attempting a second checkout on the underlying grant fails', async () => {
      const grant = cardService.issueCard({
        personaId: 'test-operator',
        merchantDomain: 'openai.com',
        maxAmount: 100,
        currency: 'USD',
      });

      // 1st spend: succeeds and burns the card
      const firstSpend = cardService.checkout({
        grantId: grant.grantId,
        amount: 100,
        currency: 'USD',
        merchantDomain: 'openai.com',
      });
      expect(firstSpend.status).toBe('approved');
      expect(firstSpend.burned).toBe(true);

      // 2nd spend attempt: fails-closed because card is already burned
      const secondSpend = cardService.checkout({
        grantId: grant.grantId,
        amount: 100,
        currency: 'USD',
        merchantDomain: 'openai.com',
      });
      expect(secondSpend.status).toBe('rejected');
      expect(secondSpend.burned).toBe(true);
      expect(secondSpend.error).toContain('Single-use virtual card has already been used and burned');
    });
  });

  describe('probeBalance()', () => {
    it('returns available virtual card limit and readiness status', async () => {
      const probe = await adapter.probeBalance();

      // No BaaS balance API configured: honest unavailable, never a fabricated limit-as-balance.
      expect(probe.balance).toBe(0);
      expect(probe.currency).toBe('USD');
      expect(probe.isStale).toBe(true);
      expect(probe.details?.burnAfterSpendEnforced).toBe(true);
      expect(String(probe.details?.error ?? '')).toContain('NOT_CONFIGURED');
    });
  });
});
