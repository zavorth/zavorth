import crypto from 'node:crypto';
import type {
  IMemoryEconomyGovernor,
  MemoryEconomyArchiveReceipt,
  MemoryEconomyAuditResult,
  MemoryEconomyBudget,
  MemoryEconomyEvaluation,
  MemoryEconomyItem,
  MemoryEconomyOptions,
} from '../../../../contracts/memory/MemoryEconomyContract.js';

const DEFAULT_BUDGET: MemoryEconomyBudget = {
  maxTotalTokens: 4000,
  maxEntries: 500,
  minDensityThreshold: 0.0001,
};

const DEFAULT_HALF_LIFE_DAYS = 30;

export class MemoryEconomyGovernor implements IMemoryEconomyGovernor {
  private readonly clock: () => Date;
  private readonly defaultBudget: MemoryEconomyBudget;
  private readonly halfLifeDays: number;

  constructor(options: MemoryEconomyOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.defaultBudget = {
      ...DEFAULT_BUDGET,
      ...options.defaultBudget,
    };
    this.halfLifeDays = options.halfLifeDays && options.halfLifeDays > 0 ? options.halfLifeDays : DEFAULT_HALF_LIFE_DAYS;
  }

  public evaluateEconomy(
    items: readonly MemoryEconomyItem[],
    budgetOverrides?: Partial<MemoryEconomyBudget>,
  ): MemoryEconomyAuditResult {
    const budget: MemoryEconomyBudget = {
      ...this.defaultBudget,
      ...budgetOverrides,
    };

    const now = this.clock();
    const evaluatedList: Array<{
      item: MemoryEconomyItem;
      tokenCost: number;
      recencyFactor: number;
      utilityScore: number;
      utilityDensity: number;
    }> = [];

    let totalTokensBefore = 0;

    for (const item of items) {
      const tokenCost = Math.max(
        1,
        typeof item.tokenCost === 'number' && item.tokenCost > 0
          ? Math.floor(item.tokenCost)
          : Math.ceil((item.key.length + item.value.length) / 4),
      );
      totalTokensBefore += tokenCost;

      const recencyFactor = this.calculateRecencyFactor(item.lastRecalledAt, now);
      const boundedTrust = Math.max(0, Math.min(1, item.trustScore));
      const boundedRelevance = Math.max(0, Math.min(1, item.relevanceScore));

      const utilityScore = (boundedRelevance * 0.5 + boundedTrust * 0.5) * recencyFactor;
      const utilityDensity = utilityScore / tokenCost;

      evaluatedList.push({
        item,
        tokenCost,
        recencyFactor,
        utilityScore: Math.round(utilityScore * 10000) / 10000,
        utilityDensity: Math.round(utilityDensity * 100000) / 100000,
      });
    }

    // Sort by utility density descending for knapsack allocation
    evaluatedList.sort((a, b) => b.utilityDensity - a.utilityDensity);

    let currentTokens = 0;
    let currentEntries = 0;

    const evaluations: MemoryEconomyEvaluation[] = [];
    const retainedItems: MemoryEconomyItem[] = [];
    const archivedItems: MemoryEconomyItem[] = [];

    const minDensity = budget.minDensityThreshold ?? 0;

    for (const entry of evaluatedList) {
      const fitsTokens = currentTokens + entry.tokenCost <= budget.maxTotalTokens;
      const fitsEntries = currentEntries + 1 <= budget.maxEntries;
      const meetsDensity = entry.utilityDensity >= minDensity;

      if (fitsTokens && fitsEntries && meetsDensity) {
        currentTokens += entry.tokenCost;
        currentEntries += 1;
        retainedItems.push(entry.item);
        evaluations.push({
          item: entry.item,
          tokenCost: entry.tokenCost,
          recencyFactor: entry.recencyFactor,
          utilityScore: entry.utilityScore,
          utilityDensity: entry.utilityDensity,
          decision: 'retain',
          reason: 'Within token and entry budget constraints with sufficient utility density.',
        });
      } else {
        archivedItems.push(entry.item);
        let archiveReason = 'Utility density lower than active memory budget threshold.';
        if (!meetsDensity) {
          archiveReason = `Utility density (${entry.utilityDensity}) falls below minimum required threshold (${minDensity}).`;
        } else if (!fitsTokens) {
          archiveReason = `Token budget limit (${budget.maxTotalTokens}) reached; evicted to cold archive.`;
        } else if (!fitsEntries) {
          archiveReason = `Max entries limit (${budget.maxEntries}) reached; evicted to cold archive.`;
        }
        evaluations.push({
          item: entry.item,
          tokenCost: entry.tokenCost,
          recencyFactor: entry.recencyFactor,
          utilityScore: entry.utilityScore,
          utilityDensity: entry.utilityDensity,
          decision: 'archive',
          reason: archiveReason,
        });
      }
    }

    const totalTokensAfter = currentTokens;
    const tokensReclaimed = Math.max(0, totalTokensBefore - totalTokensAfter);
    const timestamp = now.toISOString();

    const archivedKeys = archivedItems.map((item) => item.key);
    const retainedKeys = retainedItems.map((item) => item.key);

    const payload = `${archivedKeys.join(',')}:${retainedKeys.join(',')}:${totalTokensBefore}:${totalTokensAfter}:${timestamp}`;
    const signature = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `receipt_econ_archive_${signature.slice(0, 16)}`;

    const receipt: MemoryEconomyArchiveReceipt = {
      receiptId,
      operation: 'memory.forget.economic',
      archivedKeys,
      retainedKeys,
      totalTokensBefore,
      totalTokensAfter,
      tokensReclaimed,
      timestamp,
      signature,
    };

    return {
      budget,
      totalItemsEvaluated: items.length,
      retainedCount: retainedItems.length,
      archivedCount: archivedItems.length,
      retainedItems,
      archivedItems,
      evaluations,
      receipt,
    };
  }

  public async archiveLowDensity(
    items: readonly MemoryEconomyItem[],
    budgetOverrides?: Partial<MemoryEconomyBudget>,
  ): Promise<MemoryEconomyAuditResult> {
    return Promise.resolve(this.evaluateEconomy(items, budgetOverrides));
  }

  private calculateRecencyFactor(lastRecalledAt: string | null | undefined, now: Date): number {
    if (!lastRecalledAt) {
      return 0.5;
    }
    const recalledTimestamp = Date.parse(lastRecalledAt);
    if (Number.isNaN(recalledTimestamp)) {
      return 0.5;
    }
    const ageInMs = Math.max(0, now.getTime() - recalledTimestamp);
    const ageInDays = ageInMs / (1000 * 60 * 60 * 24);
    const lambda = Math.LN2 / this.halfLifeDays;
    const factor = Math.exp(-lambda * ageInDays);
    return Math.round(Math.max(0.01, Math.min(1.0, factor)) * 10000) / 10000;
  }
}
