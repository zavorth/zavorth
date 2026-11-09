export interface UsageActivityMetrics {
  readonly totalTokens: number;
  readonly peakDailyTokens: number;
  readonly longestSessionDuration: string;
  readonly longestSessionSeconds: number;
  readonly currentStreakDays: number;
  readonly maxStreakDays: number;
  readonly activeStreak: boolean;
}

export interface HeatmapDayCell {
  readonly date: string;
  readonly tokens: number;
  readonly level: 0 | 1 | 2 | 3 | 4;
  readonly count: number;
}

export interface HeatmapWeekItem {
  readonly weekIndex: number;
  readonly days: readonly HeatmapDayCell[];
}

export interface HeatmapGrid {
  readonly weeks: readonly HeatmapWeekItem[];
  readonly totalTrackedTokens: number;
  readonly startDate: string;
  readonly endDate: string;
}

export interface ActivityInsights {
  readonly fastModeUsed: boolean;
  readonly fastModeSummary: string;
  readonly mostUsedReasoning: string;
  readonly skillsExplored: number;
  readonly totalSkillsUsed: number;
  readonly totalChats: number;
}

export interface ToolUsageStat {
  readonly name: string;
  readonly count: number;
  readonly percentage: number;
  readonly iconName: string;
}

export interface UsageActivityData {
  readonly metrics: UsageActivityMetrics;
  readonly heatmap: HeatmapGrid;
  readonly insights: ActivityInsights;
  readonly topTools: {
    readonly tools: readonly ToolUsageStat[];
    readonly totalInvocations: number;
  };
}
