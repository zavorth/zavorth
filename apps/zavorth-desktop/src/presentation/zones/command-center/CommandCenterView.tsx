import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconActivity,
  IconChartBar,
  IconDownload,
  IconMessages,
  IconPin,
  IconPinFilled,
  IconRefresh,
  IconTool,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { Button, useLocale, useTranslator } from '@zavorth/ui';
import {
  deleteSession,
  sessionsStore,
  setActiveSession,
  togglePinSession,
} from '@/core/session/SessionBus';
import {
  loadSystemInfo,
  systemInfoStatusStore,
  systemInfoStore,
} from '@/core/settings/SettingsBus';
import { checkForUpdates, type DesktopUpdateResult } from '@/core/settings/updaterClient';
import { getRendererLogRing, rendererLogger, type RendererLogLevel } from '@/core/logging/rendererLogger';
import { UsageAndCostsView } from '@/presentation/zones/usage/UsageAndCostsView';
import { MaintenancePanel } from './MaintenancePanel';

export type CommandCenterSection = 'sessions' | 'system' | 'usage' | 'maintenance';

const SECTIONS: readonly CommandCenterSection[] = ['sessions', 'system', 'usage', 'maintenance'];
const LOG_LEVELS: readonly ('ALL' | RendererLogLevel)[] = ['ALL', 'debug', 'info', 'warn', 'error'];

function downloadSessionExport(sessionId: string, title: string, payload: unknown): void {
  const text = JSON.stringify({ sessionId, title, exportedAt: new Date().toISOString(), session: payload }, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${sessionId || 'session'}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Command Center — dedicated operations surface (legacy parity, ADR-058 Fase 2).
 *
 * Faithful adaptation of the legacy command-center sections to new-desktop
 * authorities: sessions come from the canonical SessionBus store, system
 * facts from SettingsBus system info, logs from the renderer log ring (the
 * new desktop has no backend log-file endpoint), usage embeds the canonical
 * Usage & Costs view, and maintenance reuses the Settings doctor/backup
 * transports. The legacy spawn-action endpoints (curator/memory/debug-share)
 * have no canonical successor yet and are not simulated here.
 */
export const CommandCenterView: React.FC<{
  initialSection?: CommandCenterSection;
  onClose: () => void;
  className?: string;
}> = ({ initialSection = 'sessions', onClose, className = '' }) => {
  const t = useTranslator();
  const locale = useLocale();
  const [section, setSection] = useState<CommandCenterSection>(initialSection);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [logLevel, setLogLevel] = useState<(typeof LOG_LEVELS)[number]>('ALL');
  const [logQuery, setLogQuery] = useState('');
  const [logEntries, setLogEntries] = useState(() => getRendererLogRing());
  const [updateResult, setUpdateResult] = useState<DesktopUpdateResult | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);

  const sessions = useStore(sessionsStore);
  const systemInfo = useStore(systemInfoStore);
  const systemInfoStatus = useStore(systemInfoStatusStore);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => window.clearTimeout(id);
  }, [query]);

  useEffect(() => {
    if (section === 'system') {
      void loadSystemInfo();
      setLogEntries(getRendererLogRing());
    }
  }, [section]);

  const filteredSessions = useMemo(() => {
    const sorted = [...sessions].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    const needle = debouncedQuery.toLowerCase();
    if (!needle) return sorted;
    return sorted.filter((session) =>
      `${session.title} ${session.id}`.toLowerCase().includes(needle),
    );
  }, [debouncedQuery, sessions]);

  const visibleLogs = useMemo(() => {
    const needle = logQuery.trim().toLowerCase();
    return logEntries.filter((entry) => {
      if (logLevel !== 'ALL' && entry.level !== logLevel) return false;
      if (!needle) return true;
      return `${entry.scope} ${entry.message}`.toLowerCase().includes(needle);
    });
  }, [logEntries, logLevel, logQuery]);

  const formatTimestamp = (epochMs?: number): string => {
    if (!epochMs) return '';
    const date = new Date(epochMs);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(locale).format(date);
  };

  const handleCheckUpdates = async (): Promise<void> => {
    setUpdateChecking(true);
    try {
      setUpdateResult(await checkForUpdates());
    } catch (error) {
      rendererLogger.debug('CommandCenter: update check failed', error);
      setUpdateResult({ status: 'error' });
    } finally {
      setUpdateChecking(false);
    }
  };

  const sectionLabel = (value: CommandCenterSection): string => {
    switch (value) {
      case 'sessions':
        return t('sidebar.sessions');
      case 'system':
        return t('settings.host.systemTitle');
      case 'usage':
        return t('blocoC.sidebar.navUsage');
      case 'maintenance':
        return t('settings.doctor.title');
    }
  };

  const sectionIcon = (value: CommandCenterSection): React.ReactNode => {
    switch (value) {
      case 'sessions':
        return <IconMessages size={15} />;
      case 'system':
        return <IconActivity size={15} />;
      case 'usage':
        return <IconChartBar size={15} />;
      case 'maintenance':
        return <IconTool size={15} />;
    }
  };

  return (
    <div className={`flex h-full min-h-0 ${className}`} data-testid="command-center">
      <nav className="flex w-48 shrink-0 flex-col gap-1 border-r border-zv-line/70 p-3" aria-label={t('statusbar.item.commandCenter')}>
        {SECTIONS.map((value) => (
          <button
            key={value}
            type="button"
            aria-current={section === value ? 'page' : undefined}
            onClick={() => setSection(value)}
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
              section === value
                ? 'bg-zv-raised text-zv-primary'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            {sectionIcon(value)}
            <span>{sectionLabel(value)}</span>
          </button>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col p-5">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zv-primary">{sectionLabel(section)}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {section === 'sessions' ? (
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('common.search')}
                aria-label={t('common.search')}
                className="w-56 rounded-lg border border-zv-line bg-zv-surface px-3 py-1.5 text-[12.5px] text-zv-primary outline-none focus:border-zv-accent"
              />
            ) : null}
            <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('action.close')}>
              <IconX size={15} />
            </Button>
          </div>
        </header>

        {section === 'sessions' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {filteredSessions.length === 0 ? (
              <p className="py-8 text-center text-[12.5px] text-zv-muted">
                {debouncedQuery ? t('common.search') : t('sidebar.sessions')}
              </p>
            ) : (
              <ul>
                {filteredSessions.map((session) => (
                  <li key={session.id} className="group flex items-center gap-2 py-2" data-testid="command-center-session-row">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => {
                        setActiveSession(session.id);
                        onClose();
                      }}
                    >
                      <div className="truncate text-[13px] font-medium text-zv-primary">{session.title || session.id}</div>
                      <div className="truncate text-[11.5px] text-zv-muted">
                        {formatTimestamp(session.updatedAt || session.createdAt)}
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={session.isPinned ? t('bots.sidebar.unpin') : t('bots.sidebar.pin')}
                        title={session.isPinned ? t('bots.sidebar.unpin') : t('bots.sidebar.pin')}
                        onClick={() => togglePinSession(session.id)}
                      >
                        {session.isPinned ? <IconPinFilled size={14} /> : <IconPin size={14} />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t('composer.commandMenu.export')}
                        title={t('composer.commandMenu.export')}
                        onClick={() => downloadSessionExport(session.id, session.title, session)}
                      >
                        <IconDownload size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t('action.delete')}
                        title={t('action.delete')}
                        onClick={() => setPendingDeleteId(session.id)}
                      >
                        <IconTrash size={14} />
                      </Button>
                    </div>
                    {pendingDeleteId === session.id ? (
                      <div className="flex shrink-0 items-center gap-2" data-testid="command-center-delete-confirm">
                        <Button variant="ghost" size="sm" onClick={() => setPendingDeleteId(null)}>
                          {t('action.cancel')}
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            deleteSession(session.id);
                            setPendingDeleteId(null);
                          }}
                        >
                          {t('action.confirm')}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : section === 'usage' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <UsageAndCostsView embedded onNavigateBack={() => setSection('sessions')} />
          </div>
        ) : section === 'maintenance' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <MaintenancePanel />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-4">
            <div>
              {systemInfoStatus === 'ready' && systemInfo ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full bg-zv-accent" />
                      <span className="text-[13px] font-medium text-zv-primary">{systemInfo.appVersion}</span>
                    </div>
                    <div className="mt-1 text-[11.5px] text-zv-muted">
                      {systemInfo.platform} · {systemInfo.architecture} · Electron {systemInfo.electronVersion}
                    </div>
                    {updateResult ? (
                      <div className="mt-1 text-[11.5px] text-zv-muted" data-testid="command-center-update-result">
                        {updateResult.status === 'available'
                          ? t('cockpit.updates.status.available')
                          : updateResult.status === 'up-to-date'
                            ? t('cockpit.updates.status.up_to_date')
                            : updateResult.status === 'error'
                              ? t('cockpit.updates.status.error')
                              : t('conversations.presence.offline')}
                        {updateResult.version ? ` · ${updateResult.version}` : ''}
                        {updateResult.message ? ` · ${updateResult.message}` : ''}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={updateChecking}
                      onClick={() => void handleCheckUpdates()}
                    >
                      <IconRefresh size={13} className={updateChecking ? 'animate-spin' : ''} />
                      {t('cockpit.updates.check')}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-[12.5px] text-zv-muted" data-testid="command-center-system-status">
                  {systemInfoStatus === 'loading'
                    ? t('common.loading')
                    : systemInfoStatus === 'error' || systemInfoStatus === 'unavailable'
                      ? t('conversations.presence.offline')
                      : t('status.done')}
                </p>
              )}
            </div>

            <div className="flex min-h-0 flex-col pt-2">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {LOG_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={logLevel === level}
                    onClick={() => setLogLevel(level)}
                    className={`rounded-lg px-2.5 py-1 text-[11.5px] transition-colors ${
                      logLevel === level
                        ? 'bg-zv-raised text-zv-primary'
                        : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    {level === 'ALL' ? 'all' : level}
                  </button>
                ))}
                <input
                  type="search"
                  value={logQuery}
                  onChange={(event) => setLogQuery(event.target.value)}
                  placeholder={t('common.search')}
                  aria-label={t('common.search')}
                  className="w-44 rounded-lg border border-zv-line bg-zv-surface px-3 py-1.5 text-[12px] text-zv-primary outline-none focus:border-zv-accent"
                />
                <Button variant="ghost" size="sm" onClick={() => setLogEntries(getRendererLogRing())}>
                  <IconRefresh size={13} />
                  {t('instructions.refresh')}
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto font-mono text-[11px] leading-relaxed text-zv-muted" data-testid="command-center-logs">
                {visibleLogs.length === 0 ? (
                  <p className="py-6 text-center font-sans text-[12.5px]">{t('settings.host.systemTitle')}</p>
                ) : (
                  visibleLogs.map((entry, index) => (
                    <div key={`${entry.at}-${index}`} className="truncate">
                      <span className="text-zv-muted/70">{entry.at.slice(11, 19)}</span>{' '}
                      <span className="uppercase">{entry.level}</span> [{entry.scope}] {entry.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
