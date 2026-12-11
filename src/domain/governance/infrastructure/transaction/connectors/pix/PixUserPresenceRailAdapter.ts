import { createHash, randomUUID } from 'node:crypto';
import type {
  ZavorthValueRailAdapter,
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueRailBalanceProbeResult,
  ZavorthTransactionActionKind,
} from '../../../../../../contracts/transaction/ZavorthTransactionPlaneContract.js';
import {
  AgentContextTaintTracker,
  globalAgentContextTaintTracker,
} from '../../../../../security/sentinel/AgentContextTaintTracker.js';
import { ZavorthTransactionApprovalLedgerService } from '../../ZavorthTransactionApprovalLedgerService.js';
import { PixPayloadGenerator, type PixEmvPayloadResult } from './PixPayloadGenerator.js';
import { CHANNEL_IDS } from '../../../../../channels/catalog/ChannelIdentifiers.js';

export interface PendingPixCharge {
  readonly txid: string;
  readonly amount: number;
  readonly currency: string;
  readonly merchantName: string;
  readonly pixKey: string;
  readonly emvPayload: string;
  readonly copiaECola: string;
  readonly qrVisual: string;
  readonly createdAt: string;
  readonly expiresAt: string;
  status: 'pending' | 'paid' | 'cancelled' | 'reconciled';
  endToEndId?: string;
  ledgerEntryId?: string;
}

export interface PixUserPresenceRailAdapterOptions {
  readonly id?: string;
  readonly name?: string;
  readonly taintTracker?: AgentContextTaintTracker;
  readonly ledgerService?: ZavorthTransactionApprovalLedgerService;
  readonly defaultPixKey?: string;
  readonly defaultMerchantName?: string;
  readonly defaultMerchantCity?: string;
}

export class PixUserPresenceRailAdapter implements ZavorthValueRailAdapter {
  public readonly id: string;
  public readonly name: string;
  public readonly railType = 'pix' as const;
  public readonly supportedActions: readonly ZavorthTransactionActionKind[] = [
    'purchase-submit',
    'payment-submit',
    'subscription-create',
    'api-credit-purchase',
  ];
  public readonly declaredFeeHint = 0.0;

  private readonly taintTracker: AgentContextTaintTracker;
  private readonly ledgerService: ZavorthTransactionApprovalLedgerService;
  private readonly defaultPixKey: string;
  private readonly defaultMerchantName: string;
  private readonly defaultMerchantCity: string;
  private readonly charges = new Map<string, PendingPixCharge>();

  public constructor(options: PixUserPresenceRailAdapterOptions = {}) {
    this.id = options.id ?? 'zavorth.rail.pix.user-presence';
    this.name = options.name ?? 'Zavorth Pix UserPresence QR Rail';
    this.taintTracker = options.taintTracker ?? globalAgentContextTaintTracker;
    this.ledgerService = options.ledgerService ?? new ZavorthTransactionApprovalLedgerService();
    this.defaultPixKey = options.defaultPixKey ?? 'pix@zavorth.finance';
    this.defaultMerchantName = options.defaultMerchantName ?? 'ZAVORTH PLATFORM';
    this.defaultMerchantCity = options.defaultMerchantCity ?? 'SAO PAULO';
  }

  public async rehearse(intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> {
    const simulatedAt = new Date().toISOString();

    if (this.taintTracker.isTainted()) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: false,
        simulatedAt,
        error: 'Session context is TAINTED - PIX QR Code generation blocked by Sentinel',
      };
    }

    if (intent.amount <= 0) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Invalid transaction amount: ${intent.amount}`,
      };
    }

    const quoteId = `quote-pix-qr-${randomUUID().slice(0, 12)}`;

    return {
      viable: true,
      estimatedFee: 0.0,
      feeCurrency: intent.currency,
      balanceSufficient: true,
      networkHealthy: true,
      simulatedAt,
      quoteId,
      estimatedSettlementMs: 5000, // Waits for user presence interaction
      warnings: ['User Presence required: Dynamic QR Code will be dispatched to chat'],
    };
  }

  public async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
    const executedAt = new Date().toISOString();

    if (this.taintTracker.isTainted()) {
      return {
        success: false,
        transactionId: `tx-pix-qr-tainted-${randomUUID()}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: 'Session context is TAINTED - PIX QR execution aborted by Sentinel',
      };
    }

    // 1. Generate unique txid
    const txid = `ZAV${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
    const pixKey = (typeof input.metadata?.pixKey === 'string' && input.metadata.pixKey) ? input.metadata.pixKey : this.defaultPixKey;
    const merchantName = input.recipient || this.defaultMerchantName;

    // 2. Generate official EMV BR Code
    const emvResult: PixEmvPayloadResult = PixPayloadGenerator.generateEmvPayload({
      key: pixKey,
      amount: input.amount,
      merchantName,
      merchantCity: this.defaultMerchantCity,
      txid,
      description: input.description,
      isDynamic: true,
    });

    const qrVisual = PixPayloadGenerator.renderTerminalQrVisual(emvResult.copiaECola, `PIX R$ ${input.amount.toFixed(2)}`);

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const charge: PendingPixCharge = {
      txid,
      amount: input.amount,
      currency: input.currency,
      merchantName,
      pixKey,
      emvPayload: emvResult.emvPayload,
      copiaECola: emvResult.copiaECola,
      qrVisual,
      createdAt: executedAt,
      expiresAt,
      status: 'pending',
    };

    this.charges.set(txid, charge);

    const receiptPayload = JSON.stringify({
      railId: this.id,
      txid,
      amount: input.amount,
      currency: input.currency,
      copiaECola: emvResult.copiaECola,
      executedAt,
    });
    const receiptHash = createHash('sha256').update(receiptPayload).digest('hex');

    return {
      success: true,
      transactionId: txid,
      actionKind: input.actionKind,
      amount: input.amount,
      currency: input.currency,
      railType: this.railType,
      receiptHash,
      executedAt,
      declaredFeeHint: 0.0,
      realFee: 0.0,
      feeCurrency: input.currency,
    };
  }

  public getPendingCharge(txid: string): PendingPixCharge | undefined {
    return this.charges.get(txid);
  }

  /**
   * Called when operator clicks [I Already Paid] button in chat.
   */
  public async confirmUserPayment(txid: string): Promise<{ success: boolean; charge?: PendingPixCharge; error?: string }> {
    const charge = this.charges.get(txid);
    if (!charge) {
      return { success: false, error: `PIX charge "${txid}" not found` };
    }

    if (charge.status === 'cancelled') {
      return { success: false, error: `PIX charge "${txid}" was already cancelled` };
    }

    const endToEndId = `E00000000${new Date().toISOString().replace(/\D/g, '').slice(0, 12)}${randomUUID().replace(/-/g, '').slice(0, 11)}`;
    charge.status = 'paid';
    charge.endToEndId = endToEndId;

    const preview = this.ledgerService.buildPreviewFromText({
      text: `PIX QR payment of ${charge.amount} ${charge.currency} to ${charge.merchantName} (txid: ${charge.txid})`,
      kind: 'pay-bill',
      actionKind: 'payment-submit',
      targetKind: 'bill',
    });

    const ledgerEntry = this.ledgerService.decide({
      preview,
      actor: 'owner',
      decision: 'approved',
      reason: `Operator confirmed PIX payment [Já Paguei] (E2E: ${endToEndId})`,
    });

    charge.ledgerEntryId = ledgerEntry.id;
    return { success: true, charge };
  }

  /**
   * Called when operator clicks [Cancelar] button in chat.
   */
  public cancelPayment(txid: string, reason = 'Cancelled by operator in chat'): { success: boolean; error?: string } {
    const charge = this.charges.get(txid);
    if (!charge) {
      return { success: false, error: `PIX charge "${txid}" not found` };
    }

    if (charge.status === 'paid' || charge.status === 'reconciled') {
      return { success: false, error: `PIX charge "${txid}" is already settled and cannot be cancelled` };
    }

    charge.status = 'cancelled';
    return { success: true };
  }

  /**
   * Simulates receipt of BACEN settlement webhook.
   */
  public handleBacenWebhook(notification: { txid: string; endToEndId: string; amount: number }): boolean {
    const charge = this.charges.get(notification.txid);
    if (!charge) return false;

    charge.status = 'reconciled';
    charge.endToEndId = notification.endToEndId;
    return true;
  }

  public async probeBalance(): Promise<ValueRailBalanceProbeResult> {
    return {
      balance: 50000,
      currency: 'BRL',
      isStale: false,
      probedAt: new Date().toISOString(),
      details: {
        providerId: this.id,
        mode: 'user_presence_qr',
        channelsSupported: [CHANNEL_IDS.telegram, 'whatsapp', 'cli', 'web'],
      },
    };
  }
}
