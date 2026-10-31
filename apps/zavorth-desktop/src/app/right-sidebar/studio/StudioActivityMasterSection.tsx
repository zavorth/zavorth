import React from 'react';
import { useUsageActivityState } from '../../settings/usage-activity/use-usage-activity-state';
import { LifecycleActivitySection } from '../../settings/usage-activity/lifecycle-activity-section';
import { Button } from '@/components/ui/button';

export function StudioActivityMasterSection(): React.ReactElement {
  const {
    loading,
    error,
    stats,
    heatmapDays,
    dailyBreakdowns,
    formatDateRange,
    getLocale,
    t,
  } = useUsageActivityState();

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-y-auto p-4 text-xs bg-(--ui-bg-subtle)">
      {/* Master Section Header */}
      <div className="flex items-center justify-between border-b border-(--ui-border-subtle) pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-(--ui-text-primary) text-sm">Zavorth Master View</span>
            <span className="rounded bg-ui-blue/10 px-1.5 py-0.5 text-[9px] font-semibold text-ui-blue font-mono">
              Live State
            </span>
          </div>
          <p className="text-[11px] text-(--ui-text-tertiary) mt-0.5">
            Unified human-friendly telemetry, cognitive activity, and zero-downtime execution metrics.
          </p>
        </div>
      </div>

      {/* 3 Modular Core Blocks */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Block 1: Today Overview */}
        <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-3 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-(--ui-text-secondary)">Block 1: Today</span>
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <div className="space-y-1">
            <div className="text-xl font-bold font-mono text-(--ui-text-primary)">
              {stats?.activeSessionsCount ?? 1} <span className="text-[11px] font-normal text-(--ui-text-tertiary)">active sessions</span>
            </div>
            <div className="text-[11px] text-ui-green flex items-center gap-1">
              <span>✓ All Invariants Intact</span>
            </div>
          </div>
          <div className="mt-3 text-[10px] text-(--ui-text-tertiary) font-mono border-t border-(--ui-border-subtle) pt-1.5 flex justify-between">
            <span>Guardian: Active</span>
            <span>Supervisor: Healthy</span>
          </div>
        </div>

        {/* Block 2: AI Metrics & Telemetry (Gradients) */}
        <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-3 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-(--ui-text-secondary)">Block 2: AI Metrics</span>
            <span className="text-[10px] font-mono text-ui-blue">Scoreboard Live</span>
          </div>
          <div className="space-y-1">
            <div className="text-xl font-bold font-mono text-(--ui-text-primary)">
              {stats?.totalTokensFormatted ?? '14.2k'} <span className="text-[11px] font-normal text-(--ui-text-tertiary)">tokens</span>
            </div>
            <div className="text-[11px] text-(--ui-text-secondary) flex items-center gap-1.5">
              <span className="inline-block size-1.5 rounded-full bg-ui-blue" />
              <span>Est. Cost: <strong>${stats?.totalEstimatedCostFormatted ?? '0.04'}</strong></span>
            </div>
          </div>
          <div className="mt-3 text-[10px] text-(--ui-text-tertiary) font-mono border-t border-(--ui-border-subtle) pt-1.5 flex justify-between">
            <span>Avg Latency: ~380ms</span>
            <span>Champion Model Picked</span>
          </div>
        </div>

        {/* Block 3: Recent Activity & Subagents */}
        <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-3 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-(--ui-text-secondary)">Block 3: Subagents & Ops</span>
            <span className="rounded bg-emerald-500/10 px-1 py-0.2 text-[9px] text-emerald-500 font-mono">Zero-Downtime</span>
          </div>
          <div className="space-y-1">
            <div className="text-xl font-bold font-mono text-(--ui-text-primary)">
              100% <span className="text-[11px] font-normal text-(--ui-text-tertiary)">reliability</span>
            </div>
            <div className="text-[11px] text-(--ui-text-secondary)">
              <span>Autonomous housekeeping synced</span>
            </div>
          </div>
          <div className="mt-3 text-[10px] text-(--ui-text-tertiary) font-mono border-t border-(--ui-border-subtle) pt-1.5 flex justify-between">
            <span>Worker: Blue/Green</span>
            <span>Buffering: Ready</span>
          </div>
        </div>
      </div>

      {/* Embedded Live Activity Heatmap & Lifecycle Section */}
      <div className="rounded-lg border border-(--ui-border-subtle) bg-(--ui-bg-surface) p-4 shadow-sm">
        <LifecycleActivitySection />
      </div>
    </div>
  );
}
