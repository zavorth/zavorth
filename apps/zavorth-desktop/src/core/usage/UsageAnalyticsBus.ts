import { atom } from 'nanostores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;
export type HeatmapViewFilter = 'daily' | 'weekly' | 'cumulative';

export interface HeatmapDayCell {
  readonly date: string;
  readonly tokens: number;
  readonly level: HeatmapLevel;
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

export interface UsageActivityMetrics {
  readonly totalTokens: number;
  readonly peakDailyTokens: number;
  readonly longestSessionDuration: string;
  readonly longestSessionSeconds: number;
  readonly currentStreakDays: number;
  readonly maxStreakDays: number;
  readonly activeStreak: boolean;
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
  readonly category: string;
}

export interface UsageActivityData {
  readonly metrics: UsageActivityMetrics;
  readonly heatmap: HeatmapGrid;
  readonly insights: ActivityInsights;
  readonly topTools: readonly ToolUsageStat[];
}

export interface ModelSpendSummary {
  readonly modelKey: string;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly estimatedCostUsd: number;
}

export interface BillingCostSummary {
  readonly generatedAt: string;
  readonly sessionsScanned: number;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly estimatedCostUsd: number;
  readonly estimatedSavingsUsd: number;
  readonly byModel: readonly ModelSpendSummary[];
}

export interface ActorSpendSummary {
  readonly actor: string | null;
  readonly mode: string | null;
  readonly turns: number;
  readonly totalTokens: number;
  readonly costUsd: number;
}

export interface UsageCostsDashboardState {
  readonly activity: UsageActivityData;
  readonly billing: BillingCostSummary | null;
  readonly actors: readonly ActorSpendSummary[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly lastUpdatedAt: string | null;
}

interface RawUsageActivityResponse {
  readonly ok?: boolean;
  readonly data?: {
    readonly metrics?: {
      readonly totalTokens?: number;
      readonly peakDailyTokens?: number;
      readonly longestSessionDuration?: string;
      readonly longestSessionSeconds?: number;
      readonly currentStreakDays?: number;
      readonly maxStreakDays?: number;
      readonly activeStreak?: boolean;
    };
    readonly heatmap?: {
      readonly weeks?: readonly (readonly HeatmapDayCell[] | HeatmapWeekItem)[];
      readonly totalTrackedTokens?: number;
      readonly startDate?: string;
      readonly endDate?: string;
    };
    readonly insights?: {
      readonly fastModeSessions?: number;
      readonly fastModeUsed?: boolean;
      readonly fastModeSummary?: string;
      readonly predominantReasoningEffort?: string;
      readonly reasoningEffortPercentage?: number;
      readonly mostUsedReasoning?: string;
      readonly skillsExplored?: number;
      readonly skillsActivelyUsed?: number;
      readonly totalSkillsUsed?: number;
      readonly totalSessions?: number;
      readonly totalChats?: number;
    };
    readonly topTools?: readonly {
      readonly tool?: string;
      readonly name?: string;
      readonly executions?: number;
      readonly count?: number;
      readonly category?: string;
    }[];
  };
}

interface RawBillingResponse {
  readonly generatedAt?: string;
  readonly sessionsScanned?: number;
  readonly totals?: {
    readonly calls?: number;
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly estimatedCostUsd?: number;
    readonly estimatedSavingsUsd?: number;
  };
  readonly byModel?: readonly ModelSpendSummary[];
}

interface RawActorsResponse {
  readonly ok?: boolean;
  readonly data?: readonly ActorSpendSummary[];
}

export function createEmptyHeatmapGrid(): HeatmapGrid {
  return {
    weeks: Array.from({ length: 53 }, (_, weekIndex) => ({
      weekIndex,
      days: Array.from({ length: 7 }, () => ({
        date: '',
        tokens: 0,
        level: 0 as HeatmapLevel,
      })),
    })),
    totalTrackedTokens: 0,
    startDate: '',
    endDate: '',
  };
}

export const EMPTY_USAGE_ACTIVITY: UsageActivityData = {
  metrics: {
    totalTokens: 0,
    peakDailyTokens: 0,
    longestSessionDuration: '0s',
    longestSessionSeconds: 0,
    currentStreakDays: 0,
    maxStreakDays: 0,
    activeStreak: false,
  },
  heatmap: createEmptyHeatmapGrid(),
  insights: {
    fastModeUsed: false,
    fastModeSummary: '',
    mostUsedReasoning: '',
    skillsExplored: 0,
    totalSkillsUsed: 0,
    totalChats: 0,
  },
  topTools: [],
};

export const $usageCostsDashboard = atom<UsageCostsDashboardState>({
  activity: EMPTY_USAGE_ACTIVITY,
  billing: null,
  actors: [],
  loading: false,
  error: null,
  lastUpdatedAt: null,
});

function clampHeatmapLevel(value: number): HeatmapLevel {
  if (value >= 4) return 4;
  if (value === 3) return 3;
  if (value === 2) return 2;
  if (value === 1) return 1;
  return 0;
}

function quantizeLevel(value: number, maxValue: number): HeatmapLevel {
  if (value <= 0 || maxValue <= 0) return 0;
  const ratio = value / maxValue;
  if (ratio >= 0.8) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

export function normalizeUsageActivityPayload(raw: RawUsageActivityResponse['data']): UsageActivityData {
  if (!raw) return EMPTY_USAGE_ACTIVITY;

  const rawWeeks = raw.heatmap?.weeks;
  const emptyWeeks = createEmptyHeatmapGrid().weeks;
  const parsedWeeks: HeatmapWeekItem[] =
    Array.isArray(rawWeeks) && rawWeeks.length > 0
      ? rawWeeks.slice(0, 53).map((entry, idx) => {
          const rawDays = Array.isArray(entry) ? entry : ((entry as HeatmapWeekItem).days ?? []);
          const paddedDays: HeatmapDayCell[] = Array.from({ length: 7 }, (_, dIdx) => {
            const cell = rawDays[dIdx];
            if (!cell) {
              return { date: '', tokens: 0, level: 0 as HeatmapLevel };
            }
            return {
              date: String(cell.date ?? ''),
              tokens: Number(cell.tokens ?? 0),
              level: clampHeatmapLevel(Number(cell.level ?? 0)),
            };
          });
          return {
            weekIndex: Array.isArray(entry) ? idx : ((entry as HeatmapWeekItem).weekIndex ?? idx),
            days: paddedDays,
          };
        })
      : [];
  const weeks: readonly HeatmapWeekItem[] = Array.from({ length: 53 }, (_, idx) => {
    return parsedWeeks[idx] ?? emptyWeeks[idx]!;
  });

  const metrics = raw.metrics;
  const insights = raw.insights;
  const rawTools = Array.isArray(raw.topTools) ? raw.topTools : [];

  return {
    metrics: {
      totalTokens: Number(metrics?.totalTokens ?? 0),
      peakDailyTokens: Number(metrics?.peakDailyTokens ?? 0),
      longestSessionDuration: metrics?.longestSessionDuration || '0s',
      longestSessionSeconds: Number(metrics?.longestSessionSeconds ?? 0),
      currentStreakDays: Number(metrics?.currentStreakDays ?? 0),
      maxStreakDays: Number(metrics?.maxStreakDays ?? 0),
      activeStreak: Boolean(metrics?.activeStreak ?? Number(metrics?.currentStreakDays ?? 0) > 0),
    },
    heatmap: {
      weeks,
      totalTrackedTokens: Number(raw.heatmap?.totalTrackedTokens ?? metrics?.totalTokens ?? 0),
      startDate: raw.heatmap?.startDate ?? '',
      endDate: raw.heatmap?.endDate ?? '',
    },
    insights: {
      fastModeUsed: Boolean((insights?.fastModeSessions ?? 0) > 0 || insights?.fastModeUsed),
      fastModeSummary:
        insights?.fastModeSummary ??
        ((insights?.fastModeSessions ?? 0) > 0 ? String(insights?.fastModeSessions) : ''),
      mostUsedReasoning:
        insights?.mostUsedReasoning ??
        (insights?.predominantReasoningEffort && insights.predominantReasoningEffort !== 'none'
          ? `${insights.predominantReasoningEffort} (${insights.reasoningEffortPercentage ?? 0}%)`
          : ''),
      skillsExplored: Number(insights?.skillsExplored ?? 0),
      totalSkillsUsed: Number(insights?.skillsActivelyUsed ?? insights?.totalSkillsUsed ?? 0),
      totalChats: Number(insights?.totalSessions ?? insights?.totalChats ?? 0),
    },
    topTools: rawTools.map((tool) => ({
      name: tool.tool || tool.name || 'tool',
      count: Number(tool.executions ?? tool.count ?? 0),
      category: tool.category || 'tool',
    })),
  };
}

export function transformHeatmapForView(
  heatmap: HeatmapGrid,
  filter: HeatmapViewFilter,
): HeatmapGrid {
  if (filter === 'daily') {
    return heatmap;
  }

  if (filter === 'weekly') {
    const weekTotals = heatmap.weeks.map((w) => w.days.reduce((sum, d) => sum + d.tokens, 0));
    const maxWeek = Math.max(0, ...weekTotals);
    return {
      ...heatmap,
      weeks: heatmap.weeks.map((week, idx) => {
        const total = weekTotals[idx] ?? 0;
        const weekLevel = quantizeLevel(total, maxWeek);
        return {
          weekIndex: week.weekIndex,
          days: week.days.map((day) => ({
            date: day.date,
            tokens: total,
            level: total > 0 ? weekLevel : 0,
          })),
        };
      }),
    };
  }

  let runningTotal = 0;
  const cumulativeByWeek = heatmap.weeks.map((week) =>
    week.days.map((day) => {
      runningTotal += day.tokens;
      return { date: day.date, tokens: runningTotal };
    }),
  );
  const maxCumulative = runningTotal;

  return {
    ...heatmap,
    weeks: heatmap.weeks.map((week, wIdx) => ({
      weekIndex: week.weekIndex,
      days: (cumulativeByWeek[wIdx] ?? []).map((entry) => ({
        date: entry.date,
        tokens: entry.tokens,
        level: quantizeLevel(entry.tokens, maxCumulative),
      })),
    })),
  };
}

export function formatCompactNumber(
  value: number,
  locale: string = typeof navigator !== 'undefined' ? navigator.language : 'en-US',
): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatUsd(amount: number, locale: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: safe > 0 && safe < 0.01 ? 4 : 2,
    maximumFractionDigits: safe > 0 && safe < 0.01 ? 4 : 2,
  }).format(safe);
}

export async function loadUsageAndCostsDashboard(): Promise<void> {
  const current = $usageCostsDashboard.get();
  $usageCostsDashboard.set({ ...current, loading: true, error: null });

  const [activityRes, billingRes, actorsRes] = await Promise.all([
    fetchGatewayHttpJson<RawUsageActivityResponse>('/api/v1/analytics/usage-activity'),
    fetchGatewayHttpJson<RawBillingResponse>('/api/billing'),
    fetchGatewayHttpJson<RawActorsResponse>('/api/v1/analytics/spend-by-actor'),
  ]);

  const anySuccess = activityRes.ok || billingRes.ok || actorsRes.ok;
  const nextActivity = activityRes.ok && activityRes.data?.data
    ? normalizeUsageActivityPayload(activityRes.data.data)
    : EMPTY_USAGE_ACTIVITY;

  const rawBilling = billingRes.ok ? billingRes.data : null;
  const nextBilling: BillingCostSummary | null = rawBilling
    ? {
        generatedAt: rawBilling.generatedAt ?? new Date().toISOString(),
        sessionsScanned: Number(rawBilling.sessionsScanned ?? 0),
        calls: Number(rawBilling.totals?.calls ?? 0),
        inputTokens: Number(rawBilling.totals?.inputTokens ?? 0),
        outputTokens: Number(rawBilling.totals?.outputTokens ?? 0),
        estimatedCostUsd: Number(rawBilling.totals?.estimatedCostUsd ?? 0),
        estimatedSavingsUsd: Number(rawBilling.totals?.estimatedSavingsUsd ?? 0),
        byModel: Array.isArray(rawBilling.byModel) ? rawBilling.byModel : [],
      }
    : null;

  const nextActors: readonly ActorSpendSummary[] =
    actorsRes.ok && Array.isArray(actorsRes.data?.data) ? actorsRes.data.data : [];

  $usageCostsDashboard.set({
    activity: nextActivity,
    billing: nextBilling,
    actors: nextActors,
    loading: false,
    error: anySuccess ? null : (activityRes.error || billingRes.error || actorsRes.error || 'Gateway unavailable'),
    lastUpdatedAt: anySuccess ? new Date().toISOString() : current.lastUpdatedAt,
  });
}
