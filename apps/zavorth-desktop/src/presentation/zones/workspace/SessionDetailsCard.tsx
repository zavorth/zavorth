import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useLocale, useTranslator, type MessageKey } from '@zavorth/ui';
import type { McpServerSummary } from '@zavorth/gateway-client-core';
import {
  IconAppWindow,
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
import { openArtifactInWindow } from '@/core/studio/openArtifactWindow';
import {
  activeWorkspaceStore,
  sessionsStore,
  activeSessionIdStore,
  botSessionsStore,
} from '@/core/session/SessionBus';
import type { WorkspaceMessage } from '@/core/session/types';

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
        console.warn('[SessionDetailsCard] Failed to load MCP catalog:', error);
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
      <div className="flex-1 flex flex-col divide-y divide-zv-line/50 overflow-y-auto scrollbar-none">
        {/* Section 1: Environment */}
        <section className="px-3.5 py-2.5 flex flex-col gap-1.5">
          <div className="text-[11.5px] font-medium text-zv-primary">{t('common.environment')}</div>
          <div
            data-testid="session-system-info"
            className="flex items-center gap-2 text-zv-secondary text-[11.5px]"
          >
            <IconDeviceDesktop size={12} stroke={1.5} className="text-zv-muted shrink-0" />
            <span className="truncate">
              {systemInfoStatus === 'ready' && systemInfo
                ? `${systemInfo.platform} · ${systemInfo.architecture}`
                : t('common.thisComputer')}
            </span>
          </div>
          <div
            data-testid="session-workspace"
            className="flex items-center gap-2 text-zv-secondary text-[11.5px] truncate"
          >
            <IconFolder size={12} stroke={1.5} className="text-zv-muted shrink-0" />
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
            <IconGitBranch size={12} stroke={1.5} className="text-zv-muted shrink-0" />
            <span className="font-mono text-[11px] text-zv-secondary truncate">
              {hasAuthoritativeDiff ? diffState?.branch || '-' : t('statusbar.state.unavailable')}
            </span>
          </div>
        </section>

        {/* Section 2: Changes */}
        <section className="px-3.5 py-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium text-zv-primary">{t('session.changes')}</span>
            {reviewAction && (
              <button
                type="button"
                onClick={reviewAction}
                className="text-[11px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
              >
                {t('common.review')}
              </button>
            )}
          </div>
          <div data-testid="session-diff" className="flex items-center gap-1.5 text-[11.5px]">
            <IconFileDiff size={12} stroke={1.5} className="text-zv-muted shrink-0" />
            {hasAuthoritativeDiff && diffState ? (
              <>
                <span className="text-zv-success font-mono tabular-nums font-medium">
                  +{diffState.totalAdditions}
                </span>
                <span className="text-zv-danger font-mono tabular-nums font-medium">
                  −{diffState.totalDeletions}
                </span>
                <span className="text-zv-secondary">
                  {t('common.filesCount', { count: diffState.files.length })}
                </span>
              </>
            ) : (
              <span className="text-zv-muted text-[11px]">{t('statusbar.state.unavailable')}</span>
            )}
          </div>
        </section>

        {/* Section 3: Usage Telemetry */}
        <section data-testid="session-usage" className="px-3.5 py-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-medium text-zv-primary">{t('common.usage')}</span>
            {telemetry?.isThinkingActive ? (
              <span className="flex items-center gap-1 text-[10px] font-mono text-zv-secondary">
                <IconActivity size={11} className="animate-spin" />
                {t('chat.thinking.active')}
              </span>
            ) : !hasTelemetry ? (
              <span className="text-[11px] text-zv-muted">{t('statusbar.state.unavailable')}</span>
            ) : null}
          </div>

          {hasTelemetry && (
            <div className="grid grid-cols-2 gap-y-1 gap-x-3 text-[11px]">
              {!hasGatewayUsage && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">{t('common.turnsLabel')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">{turnsCount}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('session.tokensPerSec')}</span>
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
                <span className="text-zv-muted">{t('session.cacheHit')}</span>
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
              {summary != null && summary.totalCostUsd != null && summary.totalCostUsd > 0 && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">{t('session.cost')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">
                    ≈ ${summary.totalCostUsd.toFixed(4)}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Section 4: Subagents */}
        <section className="px-3.5 py-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-primary">
              <IconUsers size={12} stroke={1.5} className="text-zv-muted" />
              <span>{t('context.subagents')}</span>
            </div>
            {mergedSubagents.length > 0 ? (
              <span className="text-[10.5px] font-mono tabular-nums text-zv-muted">
                {t('common.subagentsDone', { count: completedSubagents })}
              </span>
            ) : (
              <span data-testid="session-subagents" className="text-[11px] text-zv-muted">
                {t('common.empty')}
              </span>
            )}
          </div>
          {mergedSubagents.length > 0 && (
            <div data-testid="session-subagents" className="flex flex-col gap-1">
              {mergedSubagents.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between py-1 px-2 rounded-lg bg-zv-raised/60 text-[11px]"
                >
                  <span className="font-medium text-zv-primary truncate">{sub.name}</span>
                  <span className="text-[10px] font-mono text-zv-muted shrink-0">{sub.status}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 5: Session Outputs */}
        <section data-testid="session-outputs" className="px-3.5 py-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-primary">
              <IconFileCode size={12} stroke={1.5} className="text-zv-muted" />
              <span>{t('session.outputs')}</span>
            </div>
            {sessionOutputs.length > 0 ? (
              <span className="text-[10.5px] font-mono tabular-nums text-zv-muted">
                {sessionOutputs.length}
              </span>
            ) : (
              <span className="text-[11px] text-zv-muted">{t('common.empty')}</span>
            )}
          </div>
          {sessionOutputs.length > 0 && (
            <div className="flex flex-col gap-0.5 max-h-36 overflow-y-auto">
              {sessionOutputs.map((item) => (
                <div
                  key={item.filePath}
                  className="group flex items-center justify-between gap-1 rounded-md hover:bg-zv-hover/70 pr-1 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openInStudio({ filePath: item.filePath, action: 'read', lineNumber: 1 })}
                    title={item.filePath}
                    className="flex items-center justify-between gap-2 px-2 py-1 flex-1 min-w-0 text-left text-[11px] cursor-pointer"
                  >
                    <span className="font-mono text-zv-primary truncate">{item.fileName}</span>
                    <IconChevronRight size={11} className="text-zv-muted shrink-0" />
                  </button>
                  <button
                    type="button"
                    data-testid="session-output-open-window"
                    onClick={() =>
                      void openArtifactInWindow({
                        title: item.fileName,
                        filePath: item.filePath,
                      })
                    }
                    title={t('studio.openInWindow')}
                    aria-label={t('studio.openInWindow')}
                    className="p-1 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-raised transition-colors cursor-pointer shrink-0"
                  >
                    <IconAppWindow size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 6: Connectors (MCP) */}
        <section data-testid="session-connectors" className="px-3.5 py-2.5 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-primary">
              <IconPlug size={12} stroke={1.5} className="text-zv-muted" />
              <span>{t('context.connectors')}</span>
            </div>
            <button
              type="button"
              onClick={() => openSettings()}
              className="text-[11px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            >
              {t('composer.connectors.manage')}
            </button>
          </div>
          <div className="text-[11px] text-zv-muted">
            {!mcpLoaded ? (
              <span className="font-mono">{t('session.waitingTelemetry')}</span>
            ) : mcpServers.length === 0 ? (
              <span>{t('common.empty')}</span>
            ) : (
              <span className="font-mono tabular-nums text-zv-secondary">
                {connectedMcpCount}/{mcpServers.length}
                {needsAuthMcpCount > 0 ? ` · ${needsAuthMcpCount}` : ''}
              </span>
            )}
          </div>
        </section>

        {/* Section 7: Background tasks */}
        <section className="px-3.5 py-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-primary">
              <IconClock size={12} stroke={1.5} className="text-zv-muted" />
              <span>{t('workspace.backgroundTasks')}</span>
            </div>
            {activeTasks.length === 0 && (
              <span className="text-[11px] text-zv-muted">{t('common.empty')}</span>
            )}
          </div>
          {activeTasks.length > 0 && (
            <div className="flex flex-col gap-1">
              {activeTasks.map((task) => (
                <div
                  key={task.id}
                  className="py-1 px-2 rounded-lg bg-zv-raised/60 flex items-center justify-between text-[11px]"
                >
                  <span className="text-zv-primary truncate font-medium">{task.title}</span>
                  <span className="text-[10px] font-mono text-zv-muted shrink-0">{task.type}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
