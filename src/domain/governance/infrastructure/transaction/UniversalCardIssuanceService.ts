import type {
  UniversalCardRecord,
  SettlementTransactionCandidate,
} from '../../../../contracts/transaction/UniversalAssetSettlementContract.js';
import {
  CardIssuanceProviderRegistry,
  globalCardIssuanceProviderRegistry,
  type IssueCardRequest,
} from './CardIssuanceProviderRegistry.js';
import { CardPolicyRuleEngine, type CardEvaluationResult } from './CardPolicyRuleEngine.js';

export interface AuthorizeCardTransactionResult {
  readonly authorized: boolean;
  readonly cardId: string;
  readonly card?: UniversalCardRecord;
  readonly requiresHumanApproval: boolean;
  readonly rejectionCode?: string;
  readonly reason?: string;
}

export class UniversalCardIssuanceService {
  private readonly cards = new Map<string, UniversalCardRecord>();
  private readonly registry: CardIssuanceProviderRegistry;

  constructor(registry: CardIssuanceProviderRegistry = globalCardIssuanceProviderRegistry) {
    this.registry = registry;
  }

  public async issueCard(
    request: IssueCardRequest,
    providerId: string = 'sovereign-mock-issuer',
  ): Promise<UniversalCardRecord> {
    const provider = this.registry.resolve(providerId);
    if (!provider) {
      throw new Error(`Card issuance provider "${providerId}" not found in registry.`);
    }

    const card = await provider.issueCard(request);
    this.cards.set(card.cardId, card);
    return card;
  }

  public getCard(cardId: string): UniversalCardRecord | null {
    return this.cards.get(cardId) ?? null;
  }

  public listCards(filter?: { status?: UniversalCardRecord['status']; issuerId?: string }): UniversalCardRecord[] {
    let result = Array.from(this.cards.values());
    if (filter?.status) {
      result = result.filter((c) => c.status === filter.status);
    }
    if (filter?.issuerId) {
      result = result.filter((c) => c.issuerId === filter.issuerId);
    }
    return result;
  }

  public async authorizeTransaction(
    cardId: string,
    tx: SettlementTransactionCandidate,
    now: Date = new Date(),
  ): Promise<AuthorizeCardTransactionResult> {
    const card = this.getCard(cardId);
    if (!card) {
      return {
        authorized: false,
        cardId,
        requiresHumanApproval: false,
        rejectionCode: 'CARD_NOT_FOUND',
        reason: `Card "${cardId}" does not exist in the issuance plane.`,
      };
    }

    const evalResult: CardEvaluationResult = CardPolicyRuleEngine.evaluate(card, tx, now);

    return {
      authorized: evalResult.authorized,
      cardId,
      card,
      requiresHumanApproval: evalResult.requiresApproval,
      rejectionCode: evalResult.rejectionCode,
      reason: evalResult.reason,
    };
  }

  public async settleTransaction(cardId: string, amount: number): Promise<UniversalCardRecord> {
    const card = this.getCard(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found for settlement.`);

    card.currentSpend += amount;
    card.dailyTransactionCount += 1;

    // Single-use auto-destruction
    if (card.mode === 'single_use') {
      await this.terminateCard(cardId);
    }

    return card;
  }

  public async freezeCard(cardId: string): Promise<void> {
    const card = this.getCard(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found.`);
    const provider = this.registry.resolve(card.issuerId);
    if (provider) {
      await provider.freezeCard(cardId);
    }
    card.status = 'frozen';
  }

  public async terminateCard(cardId: string): Promise<void> {
    const card = this.getCard(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found.`);
    const provider = this.registry.resolve(card.issuerId);
    if (provider) {
      await provider.terminateCard(cardId);
    }
    card.status = 'terminated';
  }

  public async adjustLimit(cardId: string, newLimit: number): Promise<void> {
    const card = this.getCard(cardId);
    if (!card) throw new Error(`Card "${cardId}" not found.`);
    const provider = this.registry.resolve(card.issuerId);
    if (provider) {
      await provider.adjustLimit(cardId, newLimit);
    }
    (card as { spendLimit: number }).spendLimit = newLimit;
  }
}
