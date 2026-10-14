import type {
  CardPolicyRule,
  UniversalCardRecord,
  SettlementTransactionCandidate,
} from '../../../../contracts/transaction/UniversalAssetSettlementContract.js';

export interface CardEvaluationResult {
  readonly authorized: boolean;
  readonly requiresApproval: boolean;
  readonly rejectionCode?: string;
  readonly reason?: string;
}

export class CardPolicyRuleEngine {
  public static evaluate(
    card: UniversalCardRecord,
    tx: SettlementTransactionCandidate,
    now: Date = new Date(),
  ): CardEvaluationResult {
    // 1. Status check
    if (card.status !== 'active') {
      return {
        authorized: false,
        requiresApproval: false,
        rejectionCode: 'CARD_NOT_ACTIVE',
        reason: `Card ${card.cardId} is currently ${card.status}.`,
      };
    }

    const rules: CardPolicyRule = card.rules || {};

    // 2. Currency check
    if (rules.allowedCurrencies && rules.allowedCurrencies.length > 0) {
      const txCurr = tx.currency.toUpperCase();
      const allowed = rules.allowedCurrencies.map((c: string) => c.toUpperCase());
      if (!allowed.includes(txCurr)) {
        return {
          authorized: false,
          requiresApproval: false,
          rejectionCode: 'CURRENCY_NOT_ALLOWED',
          reason: `Currency "${tx.currency}" is not permitted for card ${card.cardId}. Allowed: [${allowed.join(', ')}].`,
        };
      }
    }

    // 3. Spend limit check
    if (card.currentSpend + tx.amount > card.spendLimit) {
      return {
        authorized: false,
        requiresApproval: false,
        rejectionCode: 'EXCEEDS_SPEND_LIMIT',
        reason: `Transaction of ${tx.amount} ${tx.currency} exceeds available limit (${card.spendLimit - card.currentSpend} remaining).`,
      };
    }

    // 4. Per-transaction limit
    if (rules.maxAmountPerTransaction !== undefined && tx.amount > rules.maxAmountPerTransaction) {
      return {
        authorized: false,
        requiresApproval: false,
        rejectionCode: 'EXCEEDS_TRANSACTION_LIMIT',
        reason: `Transaction amount ${tx.amount} exceeds max single-transaction ceiling of ${rules.maxAmountPerTransaction}.`,
      };
    }

    // 5. Daily transactions count limit
    if (rules.maxDailyTransactions !== undefined && card.dailyTransactionCount >= rules.maxDailyTransactions) {
      return {
        authorized: false,
        requiresApproval: false,
        rejectionCode: 'EXCEEDS_DAILY_LIMIT',
        reason: `Card ${card.cardId} reached its daily transaction quota of ${rules.maxDailyTransactions}.`,
      };
    }

    // 6. Merchant / Domain lock check
    const effectiveMerchants = [
      ...(rules.allowedMerchants || []),
      ...(card.merchantWhitelist || []),
    ].map((m) => m.toLowerCase().trim());

    if (effectiveMerchants.length > 0) {
      const candidateMerchant = (tx.merchantDomain || tx.recipient || '').toLowerCase().trim();
      const isMerchantPermitted = effectiveMerchants.some(
        (m) => candidateMerchant === m || candidateMerchant.endsWith(`.${m}`),
      );
      if (!isMerchantPermitted) {
        return {
          authorized: false,
          requiresApproval: false,
          rejectionCode: 'MERCHANT_NOT_ALLOWED',
          reason: `Merchant "${candidateMerchant}" is not in the whitelist for card ${card.cardId}. Allowed: [${effectiveMerchants.join(', ')}].`,
        };
      }
    }

    // 7. Day of week check
    if (rules.allowedDaysOfWeek && rules.allowedDaysOfWeek.length > 0) {
      const currentDay = now.getDay();
      if (!rules.allowedDaysOfWeek.includes(currentDay)) {
        return {
          authorized: false,
          requiresApproval: false,
          rejectionCode: 'OUTSIDE_ALLOWED_DAYS',
          reason: `Transactions on day ${currentDay} (Sunday=0..Saturday=6) are not allowed by policy.`,
        };
      }
    }

    // 8. Hour of day window check
    if (rules.allowedHoursOfDay) {
      const currentHour = now.getHours();
      const { start, end } = rules.allowedHoursOfDay;
      if (currentHour < start || currentHour >= end) {
        return {
          authorized: false,
          requiresApproval: false,
          rejectionCode: 'OUTSIDE_ALLOWED_HOURS',
          reason: `Transaction at hour ${currentHour} is outside the allowed window [${start}:00 - ${end}:00).`,
        };
      }
    }

    // 9. MCC category check
    if (rules.allowedMccCategories && rules.allowedMccCategories.length > 0) {
      if (!tx.mccCategory || !rules.allowedMccCategories.includes(tx.mccCategory)) {
        return {
          authorized: false,
          requiresApproval: false,
          rejectionCode: 'MCC_NOT_ALLOWED',
          reason: `MCC Category "${tx.mccCategory || 'unknown'}" is not in the authorized category set.`,
        };
      }
    }

    // 10. Human approval required above threshold
    if (rules.requireHumanApprovalAbove !== undefined && tx.amount > rules.requireHumanApprovalAbove) {
      return {
        authorized: true,
        requiresApproval: true,
        reason: `Transaction of ${tx.amount} ${tx.currency} exceeds human-in-the-loop threshold of ${rules.requireHumanApprovalAbove}.`,
      };
    }

    return {
      authorized: true,
      requiresApproval: false,
    };
  }
}
