import React from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
  IconFileDiff,
  IconArrowsMaximize,
  IconX,
  IconUsers,
  IconClock,
  IconActivity,
} from '@tabler/icons-react';
import {
  $activeReasoningTelemetry,
  $sessionCumulativeSummary,
  $currentContextProjections,
} from '@/core/tokens/tokenomicsStore';
import { workspaceDiffStore } from '@/core/workspace/WorkspaceFilesBus';
import {
  activeWorkspaceStore,
  sessionsStore,
  activeSessionIdStore,
  botSessionsStore,
} from '@/core/session/SessionBus';

type SafeKey = MessageKey | (string & Record<never, never>);

function tSafe(
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
  key: SafeKey,
  values?: Record<string, string | number>,
  fallback?: string,
): string {
  try {
    const res = (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
    return res || fallback || (key as string);
  } catch {
    return fallback || (key as string);
  }
}

function formatTokens(num: number): string {
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1)}M`;
  }
  if (num >= 1_000) {
    return `${(num / 1_000).toFixed(1)}K`;
  }
  return String(num);
}

export interface SessionDetailsCardProps {
  readonly onClose?: () => void;
  readonly onOpenStudio?: () => void;
}

export const SessionDetailsCard: React.FC<SessionDetailsCardProps> = ({ onClose, onOpenStudio }) => {
  const t = useTranslator();
  const telemetry = useStore($activeReasoningTelemetry);
  const summary = useStore($sessionCumulativeSummary);
  const contextProjections = useStore($currentContextProjections);
  const diffState = useStore(workspaceDiffStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);

  const hasTelemetry = Boolean(telemetry || (summary && summary.turnsCount > 0));

  const totalTokens = summary?.totalTokens ?? telemetry?.usage.totalTokens ?? 0;
  const turnsCount = summary?.turnsCount ?? (telemetry ? 1 : 0);
  const speedTokSec = telemetry?.tokensPerSecond ? Math.round(telemetry.tokensPerSecond) : 0;

  const cacheHitPercentage =
    totalTokens > 0
      ? Math.round(
          (((summary?.totalCacheReadTokens ?? telemetry?.usage.cacheReadTokens ?? 0) / totalTokens) * 100)
        )
      : 0;

  const contextUsedPercent = contextProjections?.usagePercentage ?? 0;

  const subagents = activeSession?.subagents ?? [];
  const activeTasks = activeSession?.activeTasks ?? [];

  return (
    <div className="h-full bg-zv-canvas border-t border-zv-line flex flex-col select-none text-[12px] overflow-hidden">
      {/* Pane header */}
      <div className="h-8 px-3.5 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-canvas">
        <span className="font-medium text-zv-primary text-[12px]">{t('common.session')}</span>
        <div className="flex items-center gap-1 text-zv-muted">
          <button
            type="button"
            className="p-1 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
            title={t('action.expand')}
          >
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
              title={t('action.close')}
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Pane Scrollable Content */}
      <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
        {/* Card 1: Environment */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
          <div className="font-medium text-zv-primary text-[12px]">{t('common.environment')}</div>
          <div className="flex items-center gap-2 text-zv-secondary text-[11.5px]">
            <IconDeviceDesktop size={13} className="text-zv-muted shrink-0" />
            <span>{t('common.thisComputer')}</span>
          </div>
          <div className="flex items-center gap-2 text-zv-secondary text-[11.5px] truncate">
            <IconFolder size={13} className="text-zv-muted shrink-0" />
            <span className="truncate" title={activeWorkspace.path || 'Workspace'}>
              {activeWorkspace.name || 'zavorth-workspace'}{' '}
              <span className="text-zv-muted font-mono text-[10.5px]">
                · {activeWorkspace.path || '~/workspace'}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-zv-secondary text-[11.5px]">
            <IconGitBranch size={13} className="text-zv-muted shrink-0" />
            <span className="font-mono text-[11px] text-zv-secondary truncate">
              {diffState?.branch || 'main'}
            </span>
          </div>
        </div>

        {/* Card 2: Changes */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
          <div className="font-medium text-zv-primary text-[12px]">Changes</div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[11.5px]">
              <IconFileDiff size={14} className="text-zv-muted" />
              <span className="text-zv-success font-mono font-medium">
                +{diffState?.totalAdditions ?? 0}
              </span>
              <span className="text-zv-danger font-mono font-medium">
                -{diffState?.totalDeletions ?? 0}
              </span>
              <span className="text-zv-secondary">
                {diffState?.files.length ?? 0} files
              </span>
            </div>
            {onOpenStudio && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="px-2.5 py-0.5 rounded-md border border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-primary text-[11px] font-medium transition-colors cursor-pointer"
              >
                {t('common.review')}
              </button>
            )}
          </div>
        </div>

        {/* Card 3: Usage Telemetry */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
          <div className="flex items-center justify-between">
            <div className="font-medium text-zv-primary text-[12px]">{t('common.usage')}</div>
            {telemetry?.isThinkingActive && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-zv-accent">
                <IconActivity size={11} className="animate-spin" />
                {t('chat.thinking.active')}
              </span>
            )}
          </div>

          {!hasTelemetry ? (
            <div className="text-[11px] text-zv-muted py-2 text-center font-mono">
              {tSafe(t, 'session.waitingTelemetry', undefined, 'Waiting for telemetry...')}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.turnsLabel')}</span>
                <span className="font-mono text-zv-primary tabular-nums">{turnsCount}</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">
                  {tSafe(t, 'session.tokensPerSec', undefined, 'Speed')}
                </span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {speedTokSec > 0 ? `${speedTokSec} tok/s` : '—'}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.tokenCount')}</span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {formatTokens(totalTokens)}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">
                  {tSafe(t, 'session.cacheHit', undefined, 'Cache hit')}
                </span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {cacheHitPercentage > 0 ? `${cacheHitPercentage}%` : '—'}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.contextUsed')}</span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {contextUsedPercent > 0 ? `${contextUsedPercent}%` : '—'}
                </span>
              </div>
              {summary?.totalCostUsd !== undefined && summary.totalCostUsd > 0 && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">Cost</span>
                  <span className="font-mono text-zv-primary tabular-nums">
                    ${summary.totalCostUsd.toFixed(4)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 4: Multi-Agent Subagents */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
              <IconUsers size={13} className="text-zv-accent" />
              <span>{t('context.subagents')}</span>
            </div>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken text-zv-secondary">
              {subagents.length} {t('common.active')}
            </span>
          </div>

          {subagents.length === 0 ? (
            <div className="text-[11px] text-zv-muted py-1 italic">
              {t('context.subagentsEmpty')}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {subagents.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between py-1 px-2 rounded-lg bg-zv-raised border border-zv-line text-[11px]"
                >
                  <span className="font-medium text-zv-primary">{sub.name}</span>
                  <span className="text-[10px] font-mono text-zv-secondary">{sub.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Card 5: Background tasks */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-1.5 bg-zv-canvas">
          <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
            <IconClock size={13} className="text-zv-info" />
            <span>{t('workspace.backgroundTasks')}</span>
          </div>
          {activeTasks.length === 0 ? (
            <div className="text-[11px] text-zv-muted py-0.5">
              {t('workspace.backgroundEmpty')}
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {activeTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-1.5 rounded bg-zv-raised border border-zv-line flex items-center justify-between text-[11px]"
                >
                  <span className="text-zv-primary truncate font-medium">{task.title}</span>
                  <span className="text-[10px] font-mono text-zv-muted">{task.type}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
