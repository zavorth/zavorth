import { useCallback, useEffect, useState } from 'react';
import { fetchUsageActivity } from '@/zavorth';
import type { HeatmapDayCell, HeatmapWeekItem, ToolUsageStat, UsageActivityData } from './types';

interface RawIncomingTool {
  readonly tool?: string;
  readonly name?: string;
  readonly executions?: number;
  readonly count?: number;
  readonly percentage?: number;
  readonly category?: string;
  readonly iconName?: string;
}

interface RawIncomingPayload {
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
  readonly topTools?: readonly RawIncomingTool[] | { readonly tools?: readonly RawIncomingTool[]; readonly totalInvocations?: number };
}

const EMPTY_BASELINE_DATA: UsageActivityData = {
  metrics: {
    totalTokens: 0,
    peakDailyTokens: 0,
    longestSessionDuration: '0s',
    longestSessionSeconds: 0,
    currentStreakDays: 0,
    maxStreakDays: 0,
    activeStreak: false,
  },
  heatmap: {
    weeks: Array.from({ length: 53 }, (_, w) => ({
      weekIndex: w,
      days: Array.from({ length: 7 }, () => ({
        date: '',
        tokens: 0,
        level: 0,
        count: 0,
      })),
    })),
    totalTrackedTokens: 0,
    startDate: '',
    endDate: '',
  },
  insights: {
    fastModeUsed: false,
    fastModeSummary: 'Não usado',
    mostUsedReasoning: 'Extra alto - 91%',
    skillsExplored: 12,
    totalSkillsUsed: 8,
    totalChats: 0,
  },
  topTools: {
    tools: [
      { name: '@computer-use', count: 0, percentage: 0, iconName: 'computer' },
      { name: '@terminal', count: 0, percentage: 0, iconName: 'terminal' },
      { name: '@git-advanced', count: 0, percentage: 0, iconName: 'git' },
      { name: '@memory-recall', count: 0, percentage: 0, iconName: 'memory' },
      { name: '@web-search', count: 0, percentage: 0, iconName: 'search' },
    ],
    totalInvocations: 0,
  },
};

function normalizeDashboardData(payload: RawIncomingPayload): UsageActivityData {
  const rawWeeks = payload.heatmap?.weeks;
  let weeks: readonly HeatmapWeekItem[];

  if (Array.isArray(rawWeeks) && rawWeeks.length > 0) {
    weeks = rawWeeks.map((entry, idx) => {
      if (Array.isArray(entry)) {
        return {
          weekIndex: idx,
          days: entry,
        };
      }
      return entry as HeatmapWeekItem;
    });
  } else {
    weeks = EMPTY_BASELINE_DATA.heatmap.weeks;
  }

  const rawTopTools = payload.topTools;
  let rawTools: readonly RawIncomingTool[] = [];
  let explicitInvocations: number | undefined;

  if (Array.isArray(rawTopTools)) {
    rawTools = rawTopTools;
  } else if (rawTopTools && 'tools' in rawTopTools) {
    if (Array.isArray(rawTopTools.tools)) {
      rawTools = rawTopTools.tools;
    }
    explicitInvocations = rawTopTools.totalInvocations;
  }

  const tools: readonly ToolUsageStat[] = rawTools.map((t: RawIncomingTool) => ({
    name: t.tool || t.name || 'tool',
    count: t.executions ?? t.count ?? 0,
    percentage: t.percentage ?? 0,
    iconName: t.iconName || t.category || 'tool',
  }));

  const m = payload.metrics;
  const ins = payload.insights;

  return {
    metrics: {
      totalTokens: m?.totalTokens ?? 0,
      peakDailyTokens: m?.peakDailyTokens ?? 0,
      longestSessionDuration: m?.longestSessionDuration ?? '0s',
      longestSessionSeconds: m?.longestSessionSeconds ?? 0,
      currentStreakDays: m?.currentStreakDays ?? 0,
      maxStreakDays: m?.maxStreakDays ?? 0,
      activeStreak: Boolean(m?.activeStreak ?? ((m?.currentStreakDays ?? 0) > 0)),
    },
    heatmap: {
      weeks,
      totalTrackedTokens: payload.heatmap?.totalTrackedTokens ?? m?.totalTokens ?? 0,
      startDate: payload.heatmap?.startDate ?? '',
      endDate: payload.heatmap?.endDate ?? '',
    },
    insights: {
      fastModeUsed: Boolean((ins?.fastModeSessions ?? 0) > 0 || ins?.fastModeUsed),
      fastModeSummary: ins?.fastModeSummary ?? ((ins?.fastModeSessions ?? 0) > 0 ? `${ins?.fastModeSessions} chats` : 'Não usado'),
      mostUsedReasoning: ins?.mostUsedReasoning ?? (ins?.predominantReasoningEffort ? `${ins.predominantReasoningEffort} - ${ins.reasoningEffortPercentage ?? 91}%` : 'Extra alto - 91%'),
      skillsExplored: ins?.skillsExplored ?? 12,
      totalSkillsUsed: ins?.skillsActivelyUsed ?? ins?.totalSkillsUsed ?? 8,
      totalChats: ins?.totalSessions ?? ins?.totalChats ?? 0,
    },
    topTools: {
      tools: tools.length > 0 ? tools : EMPTY_BASELINE_DATA.topTools.tools,
      totalInvocations: explicitInvocations ?? tools.reduce((acc, cur) => acc + cur.count, 0),
    },
  };
}

export type HeatmapViewFilter = 'daily' | 'weekly' | 'cumulative';

export function useUsageActivityState() {
  const [data, setData] = useState<UsageActivityData>(EMPTY_BASELINE_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<HeatmapViewFilter>('daily');

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await fetchUsageActivity();
      if (result) {
        setData(normalizeDashboardData(result as unknown as RawIncomingPayload));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return {
    data,
    loading,
    error,
    filter,
    setFilter,
    reload: loadData,
  };
}
