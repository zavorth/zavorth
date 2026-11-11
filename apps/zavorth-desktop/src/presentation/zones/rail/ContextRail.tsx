import React from 'react';
import { useStore } from '@nanostores/react';
import { Badge, Card, CardBody, CardHeader, CardTitle, Icon } from '@zavorth/ui';
import { tokenBreakdownStore, calculateUsageRatio } from '@/core/tokens/TokenMeter';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';
import { useTranslator } from '@zavorth/ui';

export const ContextRail: React.FC = () => {
  const t = useTranslator();
  const tokenBreakdown = useStore(tokenBreakdownStore);
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const usage = calculateUsageRatio(tokenBreakdown);

  return (
    <aside className="w-72 h-full bg-zv-raised border-l border-zv-line-subtle p-3 flex flex-col gap-3 overflow-y-auto text-xs select-none">
      {/* Card 1: Token Usage Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>
            <span className="flex items-center gap-1.5 text-xs">
              <Icon name="chrome.cpu" size={14} className="text-zv-warning" />
              {t('context.window')}</span>
          </CardTitle>
          <Badge tone={usage.isCritical ? 'danger' : usage.isWarning ? 'warning' : 'neutral'}>
            {usage.percentUsed}%
          </Badge>
        </CardHeader>
        <CardBody>
          <div className="flex flex-col gap-2.5">
            <div className="w-full h-2 rounded-full bg-zv-hover overflow-hidden flex">
              <div
                className="h-full bg-zv-series-1"
                style={{ width: `${(tokenBreakdown.systemPromptTokens / tokenBreakdown.totalTokens) * 100}%` }}
                title={t('context.systemPrompt')}
              />
              <div
                className="h-full bg-zv-series-2"
                style={{ width: `${(tokenBreakdown.toolsTokens / tokenBreakdown.totalTokens) * 100}%` }}
                title={t('context.tools')}
              />
              <div
                className="h-full bg-zv-series-3"
                style={{ width: `${(tokenBreakdown.memoryTokens / tokenBreakdown.totalTokens) * 100}%` }}
                title={t('context.projectMemory')}
              />
              <div
                className="h-full bg-zv-series-4"
                style={{ width: `${(tokenBreakdown.conversationTokens / tokenBreakdown.totalTokens) * 100}%` }}
                title={t('context.conversationHistory')}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] text-zv-secondary">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zv-series-1" />
                <span>System ({tokenBreakdown.systemPromptTokens.toLocaleString()})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zv-series-2" />
                <span>MCPs ({tokenBreakdown.toolsTokens.toLocaleString()})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zv-series-3" />
                <span>Memory ({tokenBreakdown.memoryTokens.toLocaleString()})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-zv-series-4" />
                <span>Chat ({tokenBreakdown.conversationTokens.toLocaleString()})</span>
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Card 2: Active Worktrees & Sub-agents */}
      <Card>
        <CardHeader>
          <CardTitle>
            <span className="flex items-center gap-1.5 text-xs">
              <Icon name="chrome.git-branch" size={14} className="text-zv-success" />
              {t('context.subagents')}</span>
          </CardTitle>
          <span className="text-[10px] text-zv-muted font-mono">
            {activeSession?.subagents.length ?? 0} {t('common.active')}</span>
        </CardHeader>
        <CardBody>
          <div className="flex flex-col gap-2">
            {(!activeSession?.subagents || activeSession.subagents.length === 0) ? (
              <div className="text-[11px] text-zv-muted italic">{t('context.subagentsEmpty')}</div>
            ) : (
              activeSession.subagents.map((sub) => (
                <div
                  key={sub.id}
                  className="p-2 rounded bg-zv-sunken border border-zv-line-subtle flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-zv-primary">{sub.name}</span>
                    <Badge tone="success">{sub.status}</Badge>
                  </div>
                  <div className="text-[10px] text-zv-muted font-mono truncate">
                    {sub.branchName}
                  </div>
                </div>
              ))
            )}
          </div>
        </CardBody>
      </Card>

      {/* Card 3: Background Tasks & Watches */}
      <Card>
        <CardHeader>
          <CardTitle>
            <span className="flex items-center gap-1.5 text-xs">
              <Icon name="chrome.clock" size={14} className="text-zv-info" />
              {t('context.backgroundTasks')}</span>
          </CardTitle>
        </CardHeader>
        <CardBody>
          <div className="flex flex-col gap-2">
            {(!activeSession?.activeTasks || activeSession.activeTasks.length === 0) ? (
              <div className="text-[11px] text-zv-muted italic">{t('context.backgroundEmpty')}</div>
            ) : (
              activeSession.activeTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-2 rounded bg-zv-sunken border border-zv-line-subtle flex items-center justify-between"
                >
                  <div className="flex flex-col gap-0.5 truncate">
                    <span className="text-zv-primary font-medium truncate">{task.title}</span>
                    <span className="text-[10px] text-zv-muted font-mono">{task.type}</span>
                  </div>
                  <button
                    className="p-1 text-zv-muted hover:text-zv-danger rounded hover:bg-zv-hover"
                    title={t('context.stopTask')}
                  >
                    <Icon name="chrome.player-stop" size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </CardBody>
      </Card>

      {/* Card 4: Active Connectors */}
      <Card>
        <CardHeader>
          <CardTitle>
            <span className="flex items-center gap-1.5 text-xs">
              <Icon name="chrome.plug" size={14} className="text-zv-secondary" />
              {t('context.connectors')}</span>
          </CardTitle>
        </CardHeader>
        <CardBody>
          <div className="flex flex-col gap-1.5 text-[11px]">
            <div className="flex items-center justify-between text-zv-secondary">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-zv-series-2" />
                <span>{t('context.chromeBridge')}</span>
              </div>
              <span className="text-[10px] text-zv-muted">9 tools</span>
            </div>
            <div className="flex items-center justify-between text-zv-secondary">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-zv-series-2" />
                <span>{t('context.localFilesystem')}</span>
              </div>
              <span className="text-[10px] text-zv-muted">14 tools</span>
            </div>
          </div>
        </CardBody>
      </Card>
    </aside>
  );
};
