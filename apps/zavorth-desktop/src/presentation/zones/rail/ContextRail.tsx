import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Icon,
  useLocale,
  useTranslator,
  type MessageKey,
  type Translator,
} from '@zavorth/ui';
import type { ContextBreakdownCategory, ContextBreakdownCategoryId } from '@zavorth/core';
import { activeSessionIdStore, sessionsStore } from '@/core/session/SessionBus';
import {
  contextWindowStore,
  loadContextWindow,
  type ContextWindowSnapshot,
} from '@/core/context/ContextWindowStore';
import { connectorsStore, loadConnectors } from '@/core/context/ConnectorsStore';

const CATEGORY_LABEL_KEYS: Record<ContextBreakdownCategoryId, MessageKey> = {
  messages: 'context.messages',
  files: 'context.files',
  tools: 'context.tools',
  skills: 'context.skills',
  system: 'context.systemPrompt',
};

const CATEGORY_BAR_CLASSES: Record<ContextBreakdownCategoryId, string> = {
  system: 'bg-zv-series-1',
  tools: 'bg-zv-series-2',
  files: 'bg-zv-series-3',
  skills: 'bg-zv-series-4',
  messages: 'bg-zv-series-5',
};

const compactFormat = (locale: string) =>
  new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });

export const ContextRail: React.FC = () => {
  const t = useTranslator();
  const locale = useLocale();
  const contextWindow = useStore(contextWindowStore);
  const connectors = useStore(connectorsStore);
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const activeSession = sessions.find((session) => session.id === activeSessionId);

  useEffect(() => {
    void loadConnectors();
  }, []);

  return (
    <aside className="w-72 h-full bg-zv-raised border-l border-zv-line-subtle p-3 flex flex-col gap-3 overflow-y-auto text-xs select-none">
      <ContextWindowCard
        status={contextWindow.status}
        breakdown={contextWindow.breakdown}
        error={contextWindow.error}
        locale={locale}
        onRetry={() => {
          if (activeSessionId !== null) {
            void loadContextWindow(activeSessionId, { reload: true });
          }
        }}
        t={t}
      />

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

      {/* Card 4: Connected MCP servers, as the Gateway reports them */}
      <Card>
        <CardHeader>
          <CardTitle>
            <span className="flex items-center gap-1.5 text-xs">
              <Icon name="chrome.plug" size={14} className="text-zv-secondary" />
              {t('context.connectors')}</span>
          </CardTitle>
          <span className="text-[10px] text-zv-muted font-mono">
            {connectors.status === 'ready' ? connectors.connectors.length : '—'}
          </span>
        </CardHeader>
        <CardBody>
          <div className="flex flex-col gap-1.5 text-[11px]">
            {connectors.connectors.length === 0 ? (
              <div className="text-[11px] text-zv-muted italic">
                {connectors.status === 'failed'
                  ? t('context.unavailable')
                  : t('context.noConnectors')}
              </div>
            ) : (
              connectors.connectors.map((connector) => (
                <div
                  key={connector.id}
                  className="flex items-center justify-between text-zv-secondary"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${connectorDotClass(connector.status)}`}
                      title={connector.status}
                    />
                    <span className="truncate">{connector.name}</span>
                  </div>
                  <span className="text-[10px] text-zv-muted shrink-0">
                    {t('context.toolCount', { count: connector.toolCount })}
                  </span>
                </div>
              ))
            )}
          </div>
        </CardBody>
      </Card>

      {/* Clean Flat Trajectory Strip (no extra card bloat) */}
      <div className="pt-2 border-t border-zv-line/40 flex flex-col gap-2" data-testid="context-rail-trajectory">
        <div className="flex items-center justify-between px-1">
          <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-zv-secondary">
            <Icon name="chrome.clock" size={13} className="text-zv-muted" />
            {t('context.trajectory')}
          </span>
          <span className="text-[10px] text-zv-muted tabular-nums">
            {activeSession?.messages.length ?? 0}
          </span>
        </div>

        {!activeSession || activeSession.messages.length === 0 ? (
          <div className="px-1 text-[11px] text-zv-muted">{t('context.trajectoryEmpty')}</div>
        ) : (
          <div className="flex flex-col divide-y divide-zv-line/30">
            {activeSession.messages.slice(-5).map((msg, idx) => (
              <div
                key={msg.id || idx}
                className="py-1.5 px-1 flex items-start gap-2 transition-colors hover:bg-zv-hover/40 rounded-md"
              >
                <span
                  className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                    msg.role === 'user' ? 'bg-zv-muted' : 'bg-zv-accent'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium text-zv-primary truncate">
                    {msg.role === 'user' ? t('context.trajectoryUser') : t('context.trajectoryAssistant')}
                  </div>
                  <div className="text-[10.5px] text-zv-muted truncate">
                    {msg.content.slice(0, 72)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};

type ContextWindowCardProps = {
  status: ContextWindowSnapshot['status'];
  breakdown: ContextWindowSnapshot['breakdown'];
  error: string | null;
  locale: string;
  onRetry: () => void;
  t: Translator;
};

function ContextWindowCard({
  status,
  breakdown,
  error,
  locale,
  onRetry,
  t,
}: ContextWindowCardProps): React.ReactElement {
  const [expandedId, setExpandedId] = useState<ContextBreakdownCategoryId | null>(null);
  const format = useMemo(() => compactFormat(locale), [locale]);
  const percent = breakdown?.percentUsed ?? null;
  const tone = percent === null ? 'neutral' : percent >= 90 ? 'danger' : percent >= 70 ? 'warning' : 'neutral';

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-1.5 text-xs">
            <Icon name="chrome.cpu" size={14} className="text-zv-warning" />
            {t('context.window')}</span>
        </CardTitle>
        <Badge tone={tone}>{percent === null ? '—' : `${percent}%`}</Badge>
      </CardHeader>
      <CardBody>
        {breakdown === null ? (
          <div className="flex flex-col gap-2">
            <div className="text-[11px] text-zv-muted italic">
              {status === 'loading' ? t('context.loading') : t('context.unavailable')}
            </div>
            {error !== null && (
              <div className="text-[10px] text-zv-muted font-mono truncate" title={error}>
                {error}
              </div>
            )}
            {status === 'failed' && (
              <button
                type="button"
                onClick={onRetry}
                className="self-start px-2 py-1 rounded border border-zv-line text-[10px] text-zv-secondary hover:bg-zv-hover"
              >
                {t('action.retry')}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <ContextBreakdownBar categories={breakdown.categories} />

            <div className="flex flex-col gap-1">
              {breakdown.categories.map((category) => (
                <ContextCategoryRow
                  key={category.id}
                  category={category}
                  expanded={expandedId === category.id}
                  format={format}
                  t={t}
                  onToggle={() =>
                    setExpandedId((current) => (current === category.id ? null : category.id))
                  }
                />
              ))}
            </div>

            <div className="flex items-center justify-between text-[10px] text-zv-muted font-mono pt-1 border-t border-zv-line-subtle">
              <span>
                {breakdown.usedTokens === null ? '—' : format.format(breakdown.usedTokens)}
                {' / '}
                {breakdown.contextLimitTokens === null
                  ? '—'
                  : format.format(breakdown.contextLimitTokens)}
              </span>
              {breakdown.remainingTokens !== null && (
                <span>{t('context.remaining', { tokens: format.format(breakdown.remainingTokens) })}</span>
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ContextBreakdownBar({ categories }: { categories: readonly ContextBreakdownCategory[] }) {
  const total = categories.reduce(
    (sum, category) => (category.tokens === null ? sum : sum + category.tokens),
    0,
  );
  if (total <= 0) {
    return <div className="w-full h-2 rounded-full bg-zv-hover" />;
  }
  return (
    <div className="w-full h-2 rounded-full bg-zv-hover overflow-hidden flex">
      {categories.map((category) => {
        if (category.tokens === null) {
          return null;
        }
        return (
          <div
            key={category.id}
            className={`h-full ${CATEGORY_BAR_CLASSES[category.id]}`}
            style={{ width: `${(category.tokens / total) * 100}%` }}
          />
        );
      })}
    </div>
  );
}

type ContextCategoryRowProps = {
  category: ContextBreakdownCategory;
  expanded: boolean;
  format: Intl.NumberFormat;
  onToggle: () => void;
  t: Translator;
};

function ContextCategoryRow({
  category,
  expanded,
  format,
  onToggle,
  t,
}: ContextCategoryRowProps): React.ReactElement {
  const expandable = category.entries.length > 0;
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={onToggle}
        disabled={!expandable}
        className={`flex items-center justify-between w-full text-left text-[11px] ${
          expandable ? 'text-zv-secondary hover:text-zv-primary' : 'text-zv-secondary'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${CATEGORY_BAR_CLASSES[category.id]}`} />
          <span className="truncate">{t(CATEGORY_LABEL_KEYS[category.id])}</span>
        </span>
        <span className="font-mono text-[10px] text-zv-muted shrink-0">
          {category.tokens === null ? t('context.notMeasured') : format.format(category.tokens)}
        </span>
      </button>
      {expanded && expandable && (
        <div className="flex flex-col gap-1 pl-3.5 pt-0.5">
          {category.entries.map((entry) => (
            <div
              key={entry.key}
              className="flex items-center justify-between gap-2 text-[10px] text-zv-muted"
              title={entry.path ?? entry.source ?? entry.name}
            >
              <span className="truncate">{entry.name}</span>
              <span className="font-mono shrink-0">
                {entry.tokens === null ? '—' : format.format(entry.tokens)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function connectorDotClass(status: string): string {
  switch (status) {
    case 'connected':
      return 'bg-zv-success';
    case 'connecting':
      return 'bg-zv-warning';
    case 'error':
      return 'bg-zv-danger';
    default:
      return 'bg-zv-muted';
  }
}
