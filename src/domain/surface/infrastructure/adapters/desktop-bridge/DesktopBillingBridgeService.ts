import {
  CostSavingsDashboardService,
  type CostSavingsDashboardSnapshot,
} from '../../../application/CostSavingsDashboardService.js';
import type { TelemetryLedgerService } from '../../../../../domain/governance/infrastructure/telemetry/TelemetryLedgerService.js';
import type { ConsolidatedTelemetryMetrics } from '../../../../../contracts/telemetry/TelemetryLedgerContract.js';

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
  readonly consolidated?: ConsolidatedTelemetryMetrics;
}

export class DesktopBillingBridgeService {
  private readonly costDashboard: CostSavingsDashboardService;
  private readonly telemetryLedger: TelemetryLedgerService | null;

  constructor(
    costDashboard?: CostSavingsDashboardService | null,
    telemetryLedger?: TelemetryLedgerService | null,
  ) {
    this.costDashboard = costDashboard || new CostSavingsDashboardService();
    this.telemetryLedger = telemetryLedger ?? null;
  }

  public getSnapshot(): CostSavingsDashboardSnapshot {
    return this.costDashboard.buildSnapshot();
  }

  public async getConsolidatedAnalytics(days = 30): Promise<DesktopUsageAnalytics> {
    const base = this.getUsageAnalytics(days);
    if (!this.telemetryLedger) {
      return base;
    }
    const consolidated = await this.telemetryLedger.getConsolidatedMetrics();
    return {
      ...base,
      consolidated,
    };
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
