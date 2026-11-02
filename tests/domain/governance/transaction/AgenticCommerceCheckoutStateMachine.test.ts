import {
  AgenticCommerceCheckoutStateMachine,
  type CommerceCheckoutConfig,
} from '../../../../src/domain/governance/infrastructure/transaction/AgenticCommerceCheckoutStateMachine.js';
import type { OpaqueCredentialRef } from '../../../../src/domain/governance/infrastructure/transaction/TransactionCredentialResolverService.js';

describe('AgenticCommerceCheckoutStateMachine - One-Click HITL Agentic Commerce', () => {
  let checkout: AgenticCommerceCheckoutStateMachine;

  const validConfig: CommerceCheckoutConfig = {
    orderId: 'ord_shop_998124',
    merchantName: 'TechStore Brasil',
    merchantUrl: 'https://techstore.example.com/checkout',
    currency: 'BRL',
    items: [
      { sku: 'SKU-LOGI-MX3', name: 'Logitech MX Master 3S', unitPrice: 450.0, quantity: 1 },
      { sku: 'SKU-USB-C-CABLE', name: 'Braided USB-C Cable 2m', unitPrice: 45.0, quantity: 2 },
    ],
  };

  const dummyOpaqueCard: OpaqueCredentialRef = {
    available: true,
    refId: 'card_vault_virtual_4242',
    opaqueUri: 'vault://credentials/card_vault_virtual_4242',
    kind: 'card',
    domain: 'techstore.example.com',
    maskedValue: '****-****-****-4242',
    requiresDoubleConfirmation: true,
    storageBackend: 'vault',
  };

  beforeEach(() => {
    checkout = new AgenticCommerceCheckoutStateMachine(validConfig);
  });

  it('initializes in cart_inspected state with exact subtotal', () => {
    expect(checkout.getState()).toBe('cart_inspected');
    expect(checkout.getSubtotal()).toBe(450.0 + 45.0 * 2); // 540.0
    expect(checkout.getTotal()).toBe(540.0);
  });

  it('resolves shipping address and computes total with shipping fee', () => {
    checkout.setShippingAddress(
      {
        recipientName: 'Mariana Lima',
        street: 'Av. Paulista',
        number: '1000',
        city: 'São Paulo',
        state: 'SP',
        postalCode: '01310-100',
        country: 'BR',
      },
      25.0, // shipping fee
    );

    expect(checkout.getState()).toBe('shipping_resolved');
    expect(checkout.getSubtotal()).toBe(540.0);
    expect(checkout.getTotal()).toBe(565.0);
  });

  it('attaches opaque payment card safely from vault', () => {
    checkout.setShippingAddress({
      recipientName: 'Mariana Lima',
      street: 'Av. Paulista',
      number: '1000',
      city: 'São Paulo',
      state: 'SP',
      postalCode: '01310-100',
      country: 'BR',
    });

    checkout.attachOpaquePaymentCard(dummyOpaqueCard);
    expect(checkout.getState()).toBe('payment_method_selected');
  });

  it('generates an Action Card with zero plaintext card leaks', () => {
    checkout.setShippingAddress({
      recipientName: 'Mariana Lima',
      street: 'Av. Paulista',
      number: '1000',
      city: 'São Paulo',
      state: 'SP',
      postalCode: '01310-100',
      country: 'BR',
    });
    checkout.attachOpaquePaymentCard(dummyOpaqueCard);

    const card = checkout.generateApprovalActionCard();

    expect(checkout.getState()).toBe('approval_pending');
    expect(card.id).toBe('card_checkout_ord_shop_998124');
    expect(card.status).toBe('pending');
    expect(card.safety.rawSecretsSerialized).toBe(false);
    expect(card.summary).toContain('BRL 540.00');

    const serialized = JSON.stringify(card);
    expect(serialized).not.toContain('4242424242424242'); // Never leaks PAN
    expect(card.actions).toHaveLength(2);
  });

  it('settles purchase only when human approval token is provided', () => {
    checkout.setShippingAddress({
      recipientName: 'Mariana Lima',
      street: 'Av. Paulista',
      number: '1000',
      city: 'São Paulo',
      state: 'SP',
      postalCode: '01310-100',
      country: 'BR',
    });
    checkout.attachOpaquePaymentCard(dummyOpaqueCard);
    checkout.generateApprovalActionCard();

    // Settle with approval token
    const receipt = checkout.settleOrder('tok_human_approved_88921', 'operator@zavorth.internal');

    expect(checkout.getState()).toBe('settled');
    expect(receipt.status).toBe('settled');
    expect(receipt.orderId).toBe('ord_shop_998124');
    expect(receipt.confirmationCode).toMatch(/^CONF-[A-F0-9]{10}$/);
    expect(receipt.receiptHash).toHaveLength(64);
    expect(receipt.paymentOpaqueRef).toBe('vault://credentials/card_vault_virtual_4242');
  });

  it('allows cancellation and prevents settling cancelled order', () => {
    checkout.cancel('User changed mind');
    expect(checkout.getState()).toBe('cancelled');

    expect(() => {
      checkout.settleOrder('token', 'operator');
    }).toThrow(/Cannot settle order in state 'cancelled'/);
  });
});
