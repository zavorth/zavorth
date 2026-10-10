export interface TelemetryLedgerRecord {
  id?: number;
  sessionId: string;
  turnId: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd?: number;
  toolsInvoked: string[];
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high' | 'extra_high' | string;
  fastMode?: boolean;
  createdAt: string;
}

export interface ConsolidatedTelemetryMetrics {
  totalTokens: number;
  totalTokensFormatted: string;
  peakDailyTokens: number;
  peakDailyTokensFormatted: string;
  longestSessionDuration: string;
  longestSessionSeconds: number;
  currentStreakDays: number;
  maxStreakDays: number;
}

export interface HeatmapDayCell {
  date: string;
  tokens: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapGridResponse {
  weeks: HeatmapDayCell[][];
  totalWeeks: number;
  startDate: string;
  endDate: string;
}

export interface ActivityInsights {
  fastModeSessions: number;
  fastModePercentage: number;
  predominantReasoningEffort: string;
  reasoningEffortPercentage: number;
  skillsExplored: number;
  skillsActivelyUsed: number;
  totalSessions: number;
}

export interface ToolUsageStat {
  tool: string;
  executions: number;
  category?: string;
}

export interface UsageActivityDashboardPayload {
  metrics: ConsolidatedTelemetryMetrics;
  heatmap: HeatmapGridResponse;
  insights: ActivityInsights;
  topTools: ToolUsageStat[];
  generatedAt: string;
}
