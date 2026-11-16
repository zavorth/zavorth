import React, { useState } from 'react';
import {
  IconTerminal2,
  IconSearch,
  IconTrash,
  IconCopy,
  IconCheck,
} from '@tabler/icons-react';
import type { StudioLogEntry } from '../../../../core/studio/StudioContracts';

export interface StudioLogsTabProps {
  readonly logs: readonly StudioLogEntry[];
  readonly filterLevel: 'all' | 'info' | 'warn' | 'error' | 'debug';
  readonly searchQuery: string;
  readonly onSetFilterLevel: (level: 'all' | 'info' | 'warn' | 'error' | 'debug') => void;
  readonly onSetSearchQuery: (query: string) => void;
  readonly onClearLogs: () => void;
}

export const StudioLogsTab: React.FC<StudioLogsTabProps> = ({
  logs,
  filterLevel,
  searchQuery,
  onSetFilterLevel,
  onSetSearchQuery,
  onClearLogs,
}) => {
  const [copied, setCopied] = useState<boolean>(false);

  const filtered = logs.filter((log) => {
    if (filterLevel !== 'all' && log.level !== filterLevel) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        log.message.toLowerCase().includes(q) ||
        (log.source && log.source.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleCopyLogs = () => {
    const text = filtered
      .map(
        (l) =>
          `[${new Date(l.timestamp).toISOString()}] [${l.level.toUpperCase()}]${
            l.source ? ` [${l.source}]` : ''
          } ${l.message}`
      )
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div data-testid="studio-logs-tab" className="flex-1 flex flex-col overflow-hidden bg-zv-code font-mono text-[11px] leading-relaxed">
      {/* Logs Toolbar */}
      <header className="h-8 px-3 bg-zv-canvas/80 border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0 select-none">
        {/* Left: Level Filters */}
        <div className="flex items-center gap-1.5">
          <IconTerminal2 size={13} className="text-zv-accent" />
          <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line text-[10px]">
            {(['all', 'info', 'warn', 'error', 'debug'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onSetFilterLevel(lvl)}
                className={`px-1.5 py-0.5 rounded uppercase font-semibold transition-colors cursor-pointer ${
                  filterLevel === lvl
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-zv-muted">
            Showing {filtered.length} of {logs.length}
          </span>
        </div>

        {/* Right: Search + Copy + Clear */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-zv-sunken px-2 py-0.5 rounded border border-zv-line">
            <IconSearch size={11} className="text-zv-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSetSearchQuery(e.target.value)}
              placeholder="Search logs..."
              className="bg-transparent border-none outline-none text-[10.5px] text-zv-primary w-28 focus:w-40 transition-all font-sans"
            />
          </div>

          <button
            type="button"
            onClick={handleCopyLogs}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-zv-sunken border border-zv-line hover:text-zv-primary transition-colors cursor-pointer text-[10px]"
            title="Copy logs to clipboard"
          >
            {copied ? <IconCheck size={11} className="text-zv-success" /> : <IconCopy size={11} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={onClearLogs}
            className="p-1 rounded text-zv-muted hover:text-zv-danger hover:bg-zv-hover transition-colors cursor-pointer"
            title="Clear logs"
          >
            <IconTrash size={12} />
          </button>
        </div>
      </header>

      {/* Logs Stream Body */}
      <div className="flex-1 overflow-auto p-3 space-y-1 select-text scrollbar-thin">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-zv-muted font-sans text-[11.5px]">
            No log entries matching filter.
          </div>
        ) : (
          filtered.map((log) => {
            const levelColor =
              log.level === 'error'
                ? 'text-zv-danger bg-zv-danger-soft border-zv-line-danger/20'
                : log.level === 'warn'
                ? 'text-zv-warning bg-zv-warning-soft border-zv-line-warning/20'
                : log.level === 'debug'
                ? 'text-zv-violet bg-zv-violet-soft border-zv-line-violet/20'
                : 'text-zv-info bg-zv-info-soft border-zv-line-info/20';

            return (
              <div
                key={log.id}
                className="flex items-start gap-2.5 py-1 px-2 rounded hover:bg-zv-hover/50 transition-colors"
              >
                <span className="text-zv-disabled text-[10px] shrink-0 select-none">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>

                <span
                  className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold uppercase shrink-0 border ${levelColor}`}
                >
                  {log.level}
                </span>

                {log.source && (
                  <span className="text-zv-muted text-[10px] shrink-0 font-semibold">
                    [{log.source}]
                  </span>
                )}

                <span className="text-zv-primary flex-1 break-all">{log.message}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
