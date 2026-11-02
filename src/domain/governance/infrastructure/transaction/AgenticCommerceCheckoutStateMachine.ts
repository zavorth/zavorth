import { createHash } from 'node:crypto';
import type { OpaqueCredentialRef } from './TransactionCredentialResolverService.js';
import type { ZavorthApprovalActionCard } from '../../../../contracts/ui/ZavorthApprovalActionCardsUxContract.js';

export type CommerceCheckoutState =
  | 'cart_inspected'
  | 'shipping_resolved'
  | 'payment_method_selected'
  | 'approval_pending'
  | 'settled'
  | 'cancelled';

export interface CommerceCartItem {
  readonly sku: string;
  readonly name: string;
  readonly unitPrice: number;
  readonly quantity: number;
}

export interface CommerceShippingAddress {
  readonly recipientName: string;
  readonly street: string;
  readonly number: string;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
  readonly country: string;
}

export interface CommerceCheckoutConfig {
  readonly orderId: string;
  readonly merchantName: string;
  readonly merchantUrl: string;
  readonly currency?: string;
  readonly items: readonly CommerceCartItem[];
}

export interface CommerceOrderReceipt {
  readonly orderId: string;
  readonly confirmationCode: string;
  readonly merchantName: string;
  readonly totalAmount: number;
  readonly currency: string;
  readonly itemsCount: number;
  readonly paymentOpaqueRef: string;
  readonly settledAt: string;
  readonly receiptHash: string;
  readonly status: 'settled';
}

export class AgenticCommerceCheckoutStateMachine {
  private state: CommerceCheckoutState = 'cart_inspected';
  private readonly orderId: string;
  private readonly merchantName: string;
  private readonly merchantUrl: string;
  private readonly currency: string;
  private readonly items: readonly CommerceCartItem[];

  private shippingAddress?: CommerceShippingAddress;
  private shippingCost = 0;
  private paymentCard?: OpaqueCredentialRef;
  private approvalToken?: string;
  private cancellationReason?: string;
  private settledReceipt?: CommerceOrderReceipt;

  public constructor(config: CommerceCheckoutConfig) {
    if (config.items.length === 0) {
      throw new Error('Cannot start checkout with empty items list.');
    }
    this.orderId = config.orderId;
    this.merchantName = config.merchantName;
    this.merchantUrl = config.merchantUrl;
    this.currency = config.currency ?? 'BRL';
    this.items = config.items;
  }

  public getState(): CommerceCheckoutState {
    return this.state;
  }

  public getSubtotal(): number {
    return this.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  }

  public getTotal(): number {
    return this.getSubtotal() + this.shippingCost;
  }

  public setShippingAddress(address: CommerceShippingAddress, shippingCost = 0): void {
    if (this.state === 'settled' || this.state === 'cancelled') {
      throw new Error(`Cannot update shipping in terminal state '${this.state}'.`);
    }
    this.shippingAddress = address;
    this.shippingCost = Math.max(0, shippingCost);
    this.state = 'shipping_resolved';
  }

  public attachOpaquePaymentCard(cardRef: OpaqueCredentialRef): void {
    if (this.state !== 'shipping_resolved') {
      throw new Error(`Shipping address must be resolved before attaching payment (current: '${this.state}').`);
    }
    if (!cardRef.available) {
      throw new Error(`Payment card '${cardRef.refId}' is not available in vault.`);
    }
    this.paymentCard = cardRef;
    this.state = 'payment_method_selected';
  }

  public generateApprovalActionCard(): ZavorthApprovalActionCard {
    if (this.state !== 'payment_method_selected') {
      throw new Error(`Payment method must be selected before generating approval card (current: '${this.state}').`);
    }

    this.state = 'approval_pending';
    const total = this.getTotal();
    const formattedTotal = `${this.currency} ${total.toFixed(2)}`;

    return {
      id: `card_checkout_${this.orderId}`,
      title: `Authorize Purchase at ${this.merchantName}`,
      summary: `Total: ${formattedTotal} (${this.items.length} items + shipping)`,
      reason: `One-Click Agentic Checkout for ${this.items.map((i) => i.name).join(', ')}`,
      status: 'pending',
      risk: total > 500 ? 'high' : 'medium',
      tone: 'danger',
      scope: `commerce:checkout:${this.merchantName}`,
      preview: {
        available: true,
        command: `zavorth commerce dry-run --order ${this.orderId}`,
        filesChanged: 0,
        commands: 1,
        networkCalls: 1,
        messages: 0,
      },
      rollback: {
        available: true,
        command: `zavorth commerce cancel --order ${this.orderId}`,
        summary: 'Cancel checkout session and unlock reserved inventory.',
      },
      receipt: {
        available: false,
        id: null,
        command: `zavorth ledger verify --order ${this.orderId}`,
      },
      actions: [
        {
          id: `approve_checkout_${this.orderId}`,
          label: `Authorize Payment of ${formattedTotal}`,
          kind: 'allow_once',
          command: `/approve order:${this.orderId}`,
          approvalId: this.orderId,
          zavorthControlCanResolveApproval: true,
          zavorthControlCanExecuteTargetAction: false,
          requiresApproval: true,
        },
        {
          id: `deny_checkout_${this.orderId}`,
          label: 'Cancel Purchase',
          kind: 'deny',
          command: `/deny order:${this.orderId}`,
          approvalId: this.orderId,
          zavorthControlCanResolveApproval: true,
          zavorthControlCanExecuteTargetAction: false,
          requiresApproval: false,
        },
      ],
      safety: {
        policyBrokerRequired: true,
        zavorthControlCanExecuteTargetAction: false,
        rawSecretsSerialized: false, // Strict zero-leakage invariant: real card digits never serialized
        approvalScopeBound: true,
      },
    };
  }

  public settleOrder(approvalToken: string, approverId: string): CommerceOrderReceipt {
    if (this.state !== 'approval_pending') {
      throw new Error(`Cannot settle order in state '${this.state}'. Action Card approval is required.`);
    }
    if (!approvalToken || approvalToken.trim().length === 0) {
      throw new Error('Valid human-in-the-loop approval token is required to settle purchase.');
    }

    this.approvalToken = approvalToken;
    this.state = 'settled';

    const settledAt = new Date().toISOString();
    const confirmationCode = `CONF-${createHash('sha256')
      .update(`${this.orderId}:${approverId}:${settledAt}`)
      .digest('hex')
      .slice(0, 10)
      .toUpperCase()}`;

    const receiptHash = createHash('sha256')
      .update(`${this.orderId}:${this.merchantName}:${this.getTotal()}:${this.paymentCard?.opaqueUri}:${approvalToken}`)
      .digest('hex');

    this.settledReceipt = {
      orderId: this.orderId,
      confirmationCode,
      merchantName: this.merchantName,
      totalAmount: this.getTotal(),
      currency: this.currency,
      itemsCount: this.items.length,
      paymentOpaqueRef: this.paymentCard?.opaqueUri ?? 'vault://card/unknown',
      settledAt,
      receiptHash,
      status: 'settled',
    };

    return this.settledReceipt;
  }

  public cancel(reason = 'Operator cancelled checkout'): void {
    if (this.state === 'settled') {
      throw new Error('Cannot cancel already settled order.');
    }
    this.state = 'cancelled';
    this.cancellationReason = reason;
  }

  public getReceipt(): CommerceOrderReceipt | undefined {
    return this.settledReceipt;
  }
}
