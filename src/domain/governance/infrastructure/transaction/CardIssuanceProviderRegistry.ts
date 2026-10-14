import crypto from 'node:crypto';
import type {
  UniversalCardRecord,
  CardLifecycleMode,
  CardPolicyRule,
} from '../../../../contracts/transaction/UniversalAssetSettlementContract.js';

export interface IssueCardRequest {
  readonly cardholderName: string;
  readonly mode: CardLifecycleMode;
  readonly currency: string;
  readonly spendLimit: number;
  readonly rules?: CardPolicyRule;
  readonly merchantWhitelist?: readonly string[];
  readonly expiresAt?: string;
}

export interface CardIssuanceProvider {
  readonly id: string;
  readonly name: string;
  readonly door: 'door1_open_standard' | 'door2_pluggable_spi' | 'door3_agent_synthesized';
  issueCard(request: IssueCardRequest): Promise<UniversalCardRecord>;
  adjustLimit(cardId: string, newLimit: number): Promise<void>;
  freezeCard(cardId: string): Promise<void>;
  terminateCard(cardId: string): Promise<void>;
}

export class SovereignMockCardIssuer implements CardIssuanceProvider {
  public readonly id = 'sovereign-mock-issuer';
  public readonly name = 'Zavorth Sovereign Sandbox Card Issuer';
  public readonly door = 'door2_pluggable_spi' as const;

  private readonly cards = new Map<string, UniversalCardRecord>();

  public async issueCard(request: IssueCardRequest): Promise<UniversalCardRecord> {
    const cardId = `card_${crypto.randomBytes(8).toString('hex')}`;
    const last4 = Math.floor(1000 + Math.random() * 9000).toString();

    const record: UniversalCardRecord = {
      cardId,
      issuerId: this.id,
      last4,
      cardholderName: request.cardholderName,
      mode: request.mode,
      currency: request.currency.toUpperCase(),
      spendLimit: request.spendLimit,
      currentSpend: 0,
      dailyTransactionCount: 0,
      status: 'active',
      rules: request.rules || {},
      merchantWhitelist: request.merchantWhitelist,
      createdAt: new Date().toISOString(),
      expiresAt: request.expiresAt,
    };

    this.cards.set(cardId, record);
    return record;
  }

  public async adjustLimit(cardId: string, newLimit: number): Promise<void> {
    const card = this.cards.get(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found in issuer ${this.id}`);
    (card as { spendLimit: number }).spendLimit = newLimit;
  }

  public async freezeCard(cardId: string): Promise<void> {
    const card = this.cards.get(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found in issuer ${this.id}`);
    card.status = 'frozen';
  }

  public async terminateCard(cardId: string): Promise<void> {
    const card = this.cards.get(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found in issuer ${this.id}`);
    card.status = 'terminated';
  }
}

export class CardIssuanceProviderRegistry {
  private readonly providers = new Map<string, CardIssuanceProvider>();

  constructor() {
    this.register(new SovereignMockCardIssuer());
  }

  public register(provider: CardIssuanceProvider): void {
    const normalized = this.normalizeId(provider.id);
    this.providers.set(normalized, provider);
  }

  public unregister(providerId: string): boolean {
    return this.providers.delete(this.normalizeId(providerId));
  }

  public resolve(providerId: string): CardIssuanceProvider | null {
    return this.providers.get(this.normalizeId(providerId)) ?? null;
  }

  public list(): readonly CardIssuanceProvider[] {
    return Array.from(this.providers.values());
  }

  private normalizeId(id: string): string {
    return id.trim().toLowerCase();
  }
}

export const globalCardIssuanceProviderRegistry = new CardIssuanceProviderRegistry();
