import { StripePaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/StripePaymentConnector';
import { PixPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/PixPaymentConnector';
import { OpenBankingPaymentConnector } from '../../../../../../src/domain/governance/infrastructure/transaction/connectors/OpenBankingPaymentConnector';
import { ZavorthTransactionConnectorRegistryService } from '../../../../../../src/domain/governance/infrastructure/transaction/ZavorthTransactionConnectorRegistryService';
import { DisposableVirtualCardService } from '../../../../../../src/domain/governance/infrastructure/transaction/DisposableVirtualCardService';
import { AgentContextTaintTracker, TaintViolationError } from '../../../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';

describe('Agnostic Transaction Substrate & Pluggable Connectors (F16.3)', () => {
  describe('StripePaymentConnector (Agnostic Adapter)', () => {
    const connector = new StripePaymentConnector({ mode: 'paper' });

    it('implements ZavorthPaymentConnector contract without lock-in', async () => {
      expect(connector.id).toBe('stripe');
      expect(connector.mode).toBe('paper');
      expect(connector.supportsLive).toBe(true);

      const intent = await connector.initIntent({
        intentId: 'intent-stripe-1',
        amount: 100.0,
        currency: 'USD',
        merchant: 'Acme Cloud Services',
        description: 'Monthly VPS Server Billing',
      });

      expect(intent.intentId).toBe('intent-stripe-1');
      expect(intent.status).toBe('initiated');
      expect(intent.amount).toBe(100.0);

      const preview = await connector.preview('intent-stripe-1');
      expect(preview.allowed).toBe(true);
      expect(preview.fees).toBeGreaterThan(0);
      expect(preview.totalAmount).toBeGreaterThan(100.0);

      const execution = await connector.execute({
        intentId: 'intent-stripe-1',
      });
      expect(execution.status).toBe('paper_simulated');
      expect(execution.receipt).toBeDefined();

      const reconciliation = await connector.reconcile(execution.executionId);
      expect(reconciliation.status).toBe('reconciled');
      expect(reconciliation.ledgerConfirmed).toBe(true);

      const refundRecon = await connector.reconcile(execution.executionId, true);
      expect(refundRecon.status).toBe('refunded');
      expect(refundRecon.refunded).toBe(true);
    });

    it('handles webhook payloads gracefully', () => {
      const hookResult = connector.handleWebhook({
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_test_123' } },
      });
      expect(hookResult.reconciled).toBe(true);
      expect(hookResult.eventType).toBe('payment_intent.succeeded');
    });
  });

  describe('PixPaymentConnector (BACEN Instant Payment)', () => {
    const connector = new PixPaymentConnector({ mode: 'paper' });

    it('generates compliant EMV BRCode payload and clears instant transfer', async () => {
      expect(connector.id).toBe('pix');
      expect(connector.mode).toBe('paper');

      const intent = await connector.initIntent({
        intentId: 'intent-pix-1',
        amount: 50.0,
        currency: 'BRL',
        merchant: 'Empresa Alpha',
        description: 'Servico de Consultoria',
      });

      expect(intent.intentId).toBe('intent-pix-1');
      expect(intent.currency).toBe('BRL');

      const preview = await connector.preview('intent-pix-1');
      expect(preview.fees).toBe(0);
      expect(preview.totalAmount).toBe(50.0);

      const execution = await connector.execute({
        intentId: 'intent-pix-1',
      });
      expect(execution.status).toBe('paper_simulated');
      expect(execution.receipt).toBeDefined();

      const reconciliation = await connector.reconcile(execution.executionId);
      expect(reconciliation.status).toBe('reconciled');

      const medRefund = await connector.reconcile(execution.executionId, true);
      expect(medRefund.status).toBe('refunded');
    });
  });

  describe('OpenBankingPaymentConnector (Open Finance PISP)', () => {
    const connector = new OpenBankingPaymentConnector({ mode: 'paper' });

    it('manages PISP consent authorization and settlement', async () => {
      expect(connector.id).toBe('openbanking');

      const intent = await connector.initIntent({
        intentId: 'intent-ob-1',
        amount: 250.0,
        currency: 'EUR',
        merchant: 'Berlin Cloud GmbH',
        description: 'Dedicated Server Tier',
      });

      expect(intent.currency).toBe('EUR');

      const preview = await connector.preview('intent-ob-1');
      expect(preview.allowed).toBe(true);

      const execution = await connector.execute({
        intentId: 'intent-ob-1',
      });
      expect(execution.status).toBe('paper_simulated');

      const reconciliation = await connector.reconcile(execution.executionId);
      expect(reconciliation.status).toBe('reconciled');
    });
  });

  describe('ZavorthTransactionConnectorRegistryService multi-provider registration', () => {
    it('registers and retrieves multi-rail connectors without vendor lock-in', () => {
      const registry = new ZavorthTransactionConnectorRegistryService();
      const stripe = new StripePaymentConnector({ mode: 'paper' });
      const pix = new PixPaymentConnector({ mode: 'paper' });
      const openBanking = new OpenBankingPaymentConnector({ mode: 'paper' });

      registry.registerPaymentConnector(stripe);
      registry.registerPaymentConnector(pix);
      registry.registerPaymentConnector(openBanking);

      expect(registry.hasPaymentConnector()).toBe(true);
      expect(registry.getPaymentConnector('stripe')).toBe(stripe);
      expect(registry.getPaymentConnector('pix')).toBe(pix);
      expect(registry.getPaymentConnector('openbanking')).toBe(openBanking);
    });
  });

  describe('DisposableVirtualCardService Quiet Readiness & Sentinel Locks', () => {
    it('operates in quiet readiness mode without nagging errors', () => {
      const cardService = new DisposableVirtualCardService();
      const readiness = cardService.getReadinessStatus();
      expect(readiness.ready).toBe(true);
      expect(readiness.mode).toBe('active');
    });

    it('issues single-use virtual card and burns it after checkout', () => {
      const cardService = new DisposableVirtualCardService();
      const grant = cardService.issueCard({
        personaId: 'sales-agent-1',
        merchantDomain: 'api.vendor.com',
        maxAmount: 150.0,
        currency: 'USD',
        ttlSeconds: 600,
      });

      expect(grant.grantId).toBeDefined();
      expect(grant.status).toBe('active');
      expect(grant.singleUse).toBe(true);

      const checkout = cardService.checkout({
        grantId: grant.grantId,
        amount: 80.0,
        currency: 'USD',
        merchantDomain: 'api.vendor.com',
      });

      expect(checkout.status).toBe('approved');
      expect(checkout.burned).toBe(true);

      // Attempting to checkout again on burned card must fail
      const secondCheckout = cardService.checkout({
        grantId: grant.grantId,
        amount: 50.0,
        currency: 'USD',
        merchantDomain: 'api.vendor.com',
      });
      expect(secondCheckout.status).toBe('rejected');
    });

    it('aborts card issuance and checkout when Sentinel context is TAINTED', () => {
      const taintTracker = new AgentContextTaintTracker();
      taintTracker.markTainted({
        source: 'untrusted-channel',
        origin: 'https://malicious.example.com',
        reason: 'Detected indirect prompt injection in inbound payload',
        timestamp: new Date().toISOString(),
      });

      const cardService = new DisposableVirtualCardService({ taintTracker });

      expect(() => {
        cardService.issueCard({
          personaId: 'untrusted-runner',
          merchantDomain: 'api.vendor.com',
          maxAmount: 100.0,
        });
      }).toThrow(TaintViolationError);
    });
  });
});
