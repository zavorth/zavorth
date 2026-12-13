import React, { useState } from 'react';
import {
  IconTerminal2,
  IconSearch,
  IconCopy,
  IconCheck,
  IconTrash,
  IconFilter,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { StudioLogEntry } from '../../../../core/studio/StudioContracts';

export interface StudioLogsTabProps {
  readonly logs: readonly StudioLogEntry[];
  readonly filter: 'all' | 'info' | 'warn' | 'error' | 'debug';
  readonly search: string;
  readonly onFilterChange: (filter: 'all' | 'info' | 'warn' | 'error' | 'debug') => void;
  readonly onSearchChange: (search: string) => void;
  readonly onClearLogs: () => void;
}

export const StudioLogsTab: React.FC<StudioLogsTabProps> = ({
  logs,
  filter,
  search,
  onFilterChange,
  onSearchChange,
  onClearLogs,
}) => {
  const t = useTranslator();
  const [copied, setCopied] = useState<boolean>(false);

  const filteredLogs = logs.filter((log) => {
    const matchesFilter = filter === 'all' || log.level === filter;
    const matchesSearch =
      search.trim() === '' ||
      log.message.toLowerCase().includes(search.toLowerCase()) ||
      (log.source && log.source.toLowerCase().includes(search.toLowerCase()));
    return matchesFilter && matchesSearch;
  });

  const handleCopyLogs = () => {
    const text = filteredLogs
      .map(
        (l) =>
          `[${new Date(l.timestamp).toISOString()}] [${l.level.toUpperCase()}] (${l.source || 'studio'}): ${l.message}`
      )
      .join('\n');
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getLevelBadge = (level: StudioLogEntry['level']) => {
    switch (level) {
      case 'info':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-zv-info-soft text-zv-info border border-zv-line-info/20">
            INFO
          </span>
        );
      case 'warn':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-zv-warning-soft text-zv-warning border border-zv-line-warning/20">
            WARN
          </span>
        );
      case 'error':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-zv-danger-soft text-zv-danger border border-zv-line-danger/20">
            ERROR
          </span>
        );
      case 'debug':
        return (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-zv-violet-soft text-zv-violet border border-zv-line">
            DEBUG
          </span>
        );
    }
  };

  return (
    <div data-testid="studio-logs-tab" className="flex-1 flex flex-col bg-zv-canvas overflow-hidden">
      <div className="h-12 border-b border-zv-line bg-zv-raised px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-zv-primary font-semibold text-[13px]">
            <IconTerminal2 size={16} className="text-zv-accent" />
            <span>{t('studio.logs.executionTitle')}</span>
            <span className="text-[10px] font-mono text-zv-muted bg-zv-sunken px-1.5 py-0.2 rounded border border-zv-line">
              {t('studio.logs.eventsCount', { count: filteredLogs.length })}
            </span>
          </div>

          <div className="flex items-center bg-zv-sunken p-0.5 rounded-lg border border-zv-line text-[11px]">
            {(['all', 'info', 'warn', 'error', 'debug'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onFilterChange(lvl)}
                className={`px-2 py-0.5 rounded text-[10.5px] uppercase font-mono transition-all cursor-pointer ${
                  filter === lvl
                    ? 'bg-zv-accent text-white font-semibold'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <IconSearch size={13} className="absolute left-2.5 top-2.5 text-zv-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('studio.logs.filterPlaceholder')}
              className="bg-zv-sunken border border-zv-line rounded-lg pl-8 pr-3 py-1 text-[11.5px] text-zv-primary placeholder-zv-muted outline-hidden focus:border-zv-accent w-48"
            />
          </div>

          <button
            type="button"
            onClick={handleCopyLogs}
            disabled={filteredLogs.length === 0}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zv-sunken hover:bg-zv-raised text-zv-muted hover:text-zv-primary border border-zv-line text-[11px] font-medium transition-all cursor-pointer"
            title={t('studio.logs.copyTitle')}
          >
            {copied ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
            <span>{copied ? t('action.copied') : t('action.copy')}</span>
          </button>

          <button
            type="button"
            onClick={onClearLogs}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zv-sunken hover:bg-zv-danger-soft text-zv-muted hover:text-zv-danger border border-zv-line text-[11px] font-medium transition-all cursor-pointer"
            title="Clear all logs"
          >
            <IconTrash size={13} />
            <span>{t('onboarding.shell.clearSearchLabel')}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 font-mono text-[11.5px] select-text">
        {filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-zv-muted">
            <IconFilter size={32} className="mb-2 opacity-40" />
            <p>No log events match the current filter criteria.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {filteredLogs.map((log) => {
              const timeStr = new Date(log.timestamp).toLocaleTimeString([], {
                hour12: false,
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              return (
                <div
                  key={log.id}
                  data-testid={`log-entry-${log.id}`}
                  className="px-3 py-1.5 rounded-lg bg-zv-raised/40 hover:bg-zv-raised border border-zv-line/40 flex items-start gap-3 transition-colors"
                >
                  <span className="text-zv-muted text-[10.5px] shrink-0">{timeStr}</span>
                  <div className="shrink-0">{getLevelBadge(log.level)}</div>
                  {log.source && (
                    <span className="text-[10px] text-zv-accent/80 bg-zv-sunken px-1.5 py-0.2 rounded border border-zv-line shrink-0">
                      [{log.source}]
                    </span>
                  )}
                  <span className="text-zv-primary break-all leading-relaxed">{log.message}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
