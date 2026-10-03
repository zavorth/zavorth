import {
  CostSavingsDashboardService,
  type CostSavingsDashboardSnapshot,
} from '../../../../../services/CostSavingsDashboardService.js';

export interface DesktopUsageAnalytics {
  readonly days: number;
  readonly totals: {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly totalTokens: number;
    readonly costUsd: number;
    readonly savingsUsd: number;
  };
  readonly daily: readonly {
    readonly date: string;
    readonly tokens: number;
    readonly costUsd: number;
  }[];
}

export class DesktopBillingBridgeService {
  private readonly costDashboard: CostSavingsDashboardService;

  constructor(costDashboard?: CostSavingsDashboardService | null) {
    this.costDashboard = costDashboard || new CostSavingsDashboardService();
  }

  public getSnapshot(): CostSavingsDashboardSnapshot {
    return this.costDashboard.buildSnapshot();
  }

  public getUsageAnalytics(days = 30): DesktopUsageAnalytics {
    const snapshot = this.costDashboard.buildSnapshot();
    const totalTokens = snapshot.totals.inputTokens + snapshot.totals.outputTokens;

    return {
      days,
      totals: {
        inputTokens: snapshot.totals.inputTokens,
        outputTokens: snapshot.totals.outputTokens,
        totalTokens,
        costUsd: snapshot.totals.estimatedCostUsd,
        savingsUsd: snapshot.totals.estimatedSavingsUsd,
      },
      daily: [
        {
          date: new Date().toISOString().slice(0, 10),
          tokens: totalTokens,
          costUsd: snapshot.totals.estimatedCostUsd,
        },
      ],
    };
  }
}
