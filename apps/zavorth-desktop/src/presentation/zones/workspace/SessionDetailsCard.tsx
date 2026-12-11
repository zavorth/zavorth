import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useLocale, useTranslator, type MessageKey } from '@zavorth/ui';
import type { McpServerSummary } from '@zavorth/gateway-client-core';
import {
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
  IconFileDiff,
  IconFileCode,
  IconPlug,
  IconUsers,
  IconClock,
  IconActivity,
  IconChevronRight,
} from '@tabler/icons-react';
import {
  $activeReasoningTelemetry,
  $sessionCumulativeSummary,
  $currentContextProjections,
} from '@/core/tokens/tokenomicsStore';
import {
  isLoadingDiffStore,
  workspaceDiffErrorStore,
  workspaceDiffStore,
  workspaceDiffUnavailableStore,
} from '@/core/workspace/WorkspaceFilesBus';
import {
  chatSessionIdStore,
  gatewaySessionsStore,
  sessionUsageTelemetryStore,
} from '@/core/gateway/GatewayStores';
import { statusStackGroupsStore } from '@/core/shell/LayoutBus';
import {
  openSettings,
  systemInfoStatusStore,
  systemInfoStore,
} from '@/core/settings/SettingsBus';
import { fetchGatewayMcpCatalog } from '@/core/settings/DomainRuntimeConsumers';
import { openInStudio } from '@/core/studio/StudioGateway';
import {
  activeWorkspaceStore,
  sessionsStore,
  activeSessionIdStore,
  botSessionsStore,
} from '@/core/session/SessionBus';
import type { WorkspaceMessage } from '@/core/session/types';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

interface SessionOutputItem {
  readonly filePath: string;
  readonly fileName: string;
}

function extractSessionOutputs(messages: readonly WorkspaceMessage[]): readonly SessionOutputItem[] {
  const seen = new Set<string>();
  const outputs: SessionOutputItem[] = [];
  for (const msg of messages) {
    if (!msg.toolCalls || msg.toolCalls.length === 0) continue;
    for (const tc of msg.toolCalls) {
      const name = (tc.toolName ?? '').toLowerCase();
      if (
        !name.includes('write') &&
        !name.includes('create') &&
        !name.includes('edit') &&
        !name.includes('patch') &&
        !name.includes('replace')
      ) {
        continue;
      }
      const args = tc.args;
      if (!args || typeof args !== 'object') continue;
      const rawPath = args.filePath ?? args.path ?? args.file ?? args.TargetFile;
      if (typeof rawPath !== 'string' || !rawPath.trim()) continue;
      const filePath = rawPath.trim();
      if (seen.has(filePath)) continue;
      seen.add(filePath);
      const fileName = filePath.split(/[/\\]/).pop() || filePath;
      outputs.push({ filePath, fileName });
    }
  }
  return outputs;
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
  readonly onReviewChanges?: () => void;
}

export const SessionDetailsCard: React.FC<SessionDetailsCardProps> = ({
  onOpenStudio,
  onReviewChanges,
}) => {
  const t = useTranslator();
  const locale = useLocale();
  const telemetry = useStore($activeReasoningTelemetry);
  const summary = useStore($sessionCumulativeSummary);
  const contextProjections = useStore($currentContextProjections);
  const diffState = useStore(workspaceDiffStore);
  const diffError = useStore(workspaceDiffErrorStore);
  const diffUnavailable = useStore(workspaceDiffUnavailableStore);
  const isLoadingDiff = useStore(isLoadingDiffStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const chatSessionId = useStore(chatSessionIdStore);
  const gatewaySessions = useStore(gatewaySessionsStore);
  const gatewayUsage = useStore(sessionUsageTelemetryStore);
  const statusStackGroups = useStore(statusStackGroupsStore);
  const systemInfo = useStore(systemInfoStore);
  const systemInfoStatus = useStore(systemInfoStatusStore);

  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);
  const gatewayWorkspace =
    gatewaySessions.find((session) => session.id === chatSessionId)?.workspace?.trim() || null;
  const resolvedWorkspacePath = gatewayWorkspace || activeWorkspace?.path || null;

  const hasAuthoritativeDiff = Boolean(
    diffState && !diffError && !diffUnavailable && !isLoadingDiff,
  );

  const hasGatewayUsage = Boolean(gatewayUsage);
  const hasTelemetry = Boolean(hasGatewayUsage || telemetry || (summary && summary.turnsCount > 0));

  const [mcpServers, setMcpServers] = useState<readonly McpServerSummary[]>([]);
  const [mcpLoaded, setMcpLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchGatewayMcpCatalog()
      .then((catalog) => {
        if (!active) return;
        setMcpServers(catalog?.servers ?? []);
        setMcpLoaded(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        rendererLogger.warn('[SessionDetailsCard] Failed to load MCP catalog:', error);
        setMcpLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [activeSessionId]);

  const sessionOutputs = useMemo(() => {
    const fromTools = extractSessionOutputs(activeSession?.messages ?? []);
    if (!hasAuthoritativeDiff || !diffState?.files?.length) {
      return fromTools;
    }
    const seen = new Set(fromTools.map((item) => item.filePath));
    const merged = [...fromTools];
    for (const diffItem of diffState.files) {
      const filePath = diffItem.file?.trim();
      if (!filePath || seen.has(filePath)) continue;
      seen.add(filePath);
      const lastSlash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
      const fileName = lastSlash >= 0 ? filePath.slice(lastSlash + 1) : filePath;
      merged.push({ filePath, fileName: fileName || filePath });
    }
    return merged;
  }, [activeSession?.messages, hasAuthoritativeDiff, diffState]);

  const connectedMcpCount = useMemo(
    () => mcpServers.filter((s) => s.enabled !== false && s.status === 'connected').length,
    [mcpServers],
  );
  const needsAuthMcpCount = useMemo(
    () => mcpServers.filter((s) => s.enabled !== false && Boolean(s.oauthConfigured && !s.oauthAuthorized)).length,
    [mcpServers],
  );

  const totalTokens = gatewayUsage?.totalTokens ?? summary?.totalTokens ?? telemetry?.usage.totalTokens ?? 0;
  const turnsCount = summary?.turnsCount ?? (telemetry ? 1 : 0);
  const speedTokSec =
    gatewayUsage?.tokensPerSecond ??
    (telemetry?.tokensPerSecond ? Math.round(telemetry.tokensPerSecond) : 0);

  const cacheHitPercentage =
    gatewayUsage?.cacheHitRate ??
    (totalTokens > 0
      ? Math.round(
          (((summary?.totalCacheReadTokens ?? telemetry?.usage.cacheReadTokens ?? 0) / totalTokens) * 100)
        )
      : 0);

  const contextUsedPercent = contextProjections?.usagePercentage ?? 0;

  const stackSubagents = statusStackGroups.find((group) => group.kind === 'subagents')?.items ?? [];
  const sessionSubagents = activeSession?.subagents ?? [];
  const mergedSubagents =
    stackSubagents.length > 0
      ? stackSubagents.map((item) => ({
          id: item.id,
          name: item.label,
          status: item.status,
        }))
      : sessionSubagents.map((sub) => ({
          id: sub.id,
          name: sub.name,
          status: sub.status,
        }));
  const completedSubagents = mergedSubagents.filter((item) => item.status === 'done').length;
  const activeTasks = activeSession?.activeTasks ?? [];
  const reviewAction = onReviewChanges ?? onOpenStudio;

  return (
    <div className="h-full bg-zv-canvas flex flex-col select-none text-[12px] overflow-hidden">
      {/* Pane Scrollable Content */}
      <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
        {/* Card 1: Environment */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-raised/35">
          <div className="font-medium text-zv-primary text-[12px]">{t('common.environment')}</div>
          <div
            data-testid="session-system-info"
            className="flex items-center gap-2 text-zv-secondary text-[11.5px]"
          >
            <IconDeviceDesktop size={13} stroke={1.4} className="text-zv-muted shrink-0" />
            <span>
              {systemInfoStatus === 'ready' && systemInfo
                ? `${systemInfo.platform} · ${systemInfo.architecture}`
                : t('common.thisComputer')}
            </span>
          </div>
          <div
            data-testid="session-workspace"
            className="flex items-center gap-2 text-zv-secondary text-[11.5px] truncate"
          >
            <IconFolder size={13} stroke={1.4} className="text-zv-muted shrink-0" />
            {resolvedWorkspacePath ? (
              <span className="truncate" title={resolvedWorkspacePath}>
                {activeWorkspace?.path === resolvedWorkspacePath && activeWorkspace.name
                  ? `${activeWorkspace.name} · ${resolvedWorkspacePath}`
                  : resolvedWorkspacePath}
              </span>
            ) : (
              <span className="truncate text-zv-muted" title={t('composer.projectHint')}>
                {t('composer.projectHint')}
              </span>
            )}
          </div>
          <div
            data-testid="session-branch"
            className="flex items-center gap-2 text-zv-secondary text-[11.5px]"
          >
            <IconGitBranch size={13} stroke={1.4} className="text-zv-muted shrink-0" />
            <span className="font-mono text-[11px] text-zv-secondary truncate">
              {hasAuthoritativeDiff ? diffState?.branch || '-' : t('statusbar.state.unavailable')}
            </span>
          </div>
        </div>

        {/* Card 2: Changes */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-raised/35">
          <div className="font-medium text-zv-primary text-[12px]">
            {t('session.changes')}
          </div>
          <div className="flex items-center justify-between">
            <div data-testid="session-diff" className="flex items-center gap-2 text-[11.5px]">
              <IconFileDiff size={14} stroke={1.4} className="text-zv-muted" />
              {hasAuthoritativeDiff && diffState ? (
                <>
                  <span className="text-zv-success font-mono font-medium">
                    +{diffState.totalAdditions}
                  </span>
                  <span className="text-zv-danger font-mono font-medium">
                    −{diffState.totalDeletions}
                  </span>
                  <span className="text-zv-secondary">
                    {t('common.filesCount', { count: diffState.files.length })}
                  </span>
                </>
              ) : (
                <span className="text-zv-muted">{t('statusbar.state.unavailable')}</span>
              )}
            </div>
            {reviewAction && (
              <button
                type="button"
                onClick={reviewAction}
                className="px-2.5 py-0.5 rounded-md border border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-primary text-[11px] font-medium transition-colors cursor-pointer"
              >
                {t('common.review')}
              </button>
            )}
          </div>
        </div>

        {/* Card 3: Usage Telemetry */}
        <div
          data-testid="session-usage"
          className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-raised/35"
        >
          <div className="flex items-center justify-between">
            <div className="font-medium text-zv-primary text-[12px]">{t('common.usage')}</div>
            {telemetry?.isThinkingActive && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-zv-secondary">
                <IconActivity size={11} className="animate-spin" />
                {t('chat.thinking.active')}
              </span>
            )}
          </div>

          {!hasTelemetry ? (
            <div className="text-[11px] text-zv-muted py-2 text-center font-mono">
              {t('statusbar.state.unavailable')}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
              {!hasGatewayUsage && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">{t('common.turnsLabel')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">{turnsCount}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">
                  {t('session.tokensPerSec')}
                </span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {speedTokSec > 0 ? t('common.tokensPerSecond', { value: speedTokSec }) : '—'}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.tokenCount')}</span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {hasGatewayUsage ? totalTokens.toLocaleString(locale) : formatTokens(totalTokens)}
                </span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">
                  {t('session.cacheHit')}
                </span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {cacheHitPercentage > 0 ? `${cacheHitPercentage}%` : '—'}
                </span>
              </div>
              {!hasGatewayUsage && (
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('zavorth:open-trajectory-inspector'))}
                  title={t('trajectory.inspectAction')}
                  data-testid="session-context-inspect-btn"
                  className="flex justify-between items-baseline text-left rounded hover:bg-zv-hover/70 -mx-1 px-1 py-0.5 transition-colors cursor-pointer"
                >
                  <span className="text-zv-muted">{t('common.contextUsed')}</span>
                  <span className="inline-flex items-center gap-0.5 font-mono text-zv-primary tabular-nums">
                    {contextUsedPercent > 0 ? `${contextUsedPercent}%` : '—'}
                    <IconChevronRight size={11} className="text-zv-muted" />
                  </span>
                </button>
              )}
              {summary?.totalCostUsd != null && summary.totalCostUsd > 0 && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">{t('session.cost')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">
                    ${summary.totalCostUsd.toFixed(4)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Card 4: Multi-Agent Subagents */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-raised/35">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
              <IconUsers size={13} stroke={1.4} className="text-zv-muted" />
              <span>{t('context.subagents')}</span>
            </div>
            {mergedSubagents.length > 0 && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken text-zv-secondary">
                {t('common.subagentsDone', { count: completedSubagents })}
              </span>
            )}
          </div>

          <div data-testid="session-subagents" className="flex flex-col gap-1.5">
            {mergedSubagents.length === 0 ? (
              <div className="text-[11px] text-zv-muted py-1">
                {t('common.empty')}
              </div>
            ) : (
              mergedSubagents.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between py-1 px-2 rounded-lg bg-zv-raised border border-zv-line text-[11px]"
                >
                  <span className="font-medium text-zv-primary">{sub.name}</span>
                  <span className="text-[10px] font-mono text-zv-secondary">{sub.status}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Card 5: Session Outputs */}
        <div
          data-testid="session-outputs"
          className="border border-zv-line rounded-xl p-3 flex flex-col gap-1.5 bg-zv-raised/35"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
              <IconFileCode size={13} stroke={1.4} className="text-zv-muted" />
              <span>{t('session.outputs')}</span>
            </div>
            {sessionOutputs.length > 0 && (
              <span className="text-[10px] font-mono tabular-nums text-zv-muted">
                {sessionOutputs.length}
              </span>
            )}
          </div>
          {sessionOutputs.length === 0 ? (
            <div className="text-[11px] text-zv-muted py-0.5">
              {t('session.outputsEmpty')}
            </div>
          ) : (
            <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
              {sessionOutputs.map((item) => (
                <button
                  key={item.filePath}
                  type="button"
                  onClick={() => openInStudio({ filePath: item.filePath, action: 'read', lineNumber: 1 })}
                  title={item.filePath}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-zv-raised/70 hover:bg-zv-hover border border-zv-line/80 text-left text-[11px] transition-colors cursor-pointer"
                >
                  <span className="font-mono text-zv-primary truncate">{item.fileName}</span>
                  <IconChevronRight size={11} className="text-zv-muted shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Card 6: Connectors (MCP) */}
        <div
          data-testid="session-connectors"
          className="border border-zv-line rounded-xl p-3 flex flex-col gap-1.5 bg-zv-raised/35"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
              <IconPlug size={13} stroke={1.4} className="text-zv-muted" />
              <span>{t('context.connectors')}</span>
            </div>
            <button
              type="button"
              onClick={() => openSettings()}
              className="text-[10.5px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            >
              {t('composer.connectors.manage')}
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-zv-secondary">
            {!mcpLoaded ? (
              <span className="text-zv-muted font-mono">{t('session.waitingTelemetry')}</span>
            ) : mcpServers.length === 0 ? (
              <span className="text-zv-muted">{t('common.empty')}</span>
            ) : (
              <span className="font-mono tabular-nums text-zv-primary">
                {connectedMcpCount}/{mcpServers.length}
                {needsAuthMcpCount > 0 ? ` · ${needsAuthMcpCount}` : ''}
              </span>
            )}
          </div>
        </div>

        {/* Card 7: Background tasks */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-1.5 bg-zv-raised/35">
          <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
            <IconClock size={13} stroke={1.4} className="text-zv-muted" />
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
