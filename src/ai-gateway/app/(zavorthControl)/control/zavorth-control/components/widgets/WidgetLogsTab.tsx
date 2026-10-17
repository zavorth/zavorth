'use client';

/**
 * WidgetLogsTab — the Tab 6 execution logs view of the Zavorth Studio
 * canvas, extracted verbatim from ZavorthControlCanvasPanel (FASE 3).
 * Client-pure presentation: data and callbacks arrive exclusively via
 * props.
 */
import { LogsIcon } from './canvasStudioIcons.js';
import type { CanvasLogItem } from './canvasPanelTypes.js';

export interface WidgetLogsTabProps {
  logFilterLevel: 'all' | 'info' | 'warn' | 'error' | 'debug';
  setLogFilterLevel: (level: 'all' | 'info' | 'warn' | 'error' | 'debug') => void;
  logSearchQuery: string;
  setLogSearchQuery: (query: string) => void;
  filteredLogs: CanvasLogItem[];
  logs: CanvasLogItem[];
}

export function WidgetLogsTab({
  logFilterLevel,
  setLogFilterLevel,
  logSearchQuery,
  setLogSearchQuery,
  filteredLogs,
  logs,
}: WidgetLogsTabProps) {
  return (
          <div id="zv-canvas-logs-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-logs-view" data-testid="zv-canvas-logs-view">
            <div className="zv-canvas-logs-toolbar">
              {/* Level Filter Pills */}
              <div className="zv-canvas-logs-level-filters" role="group" aria-label="Filter logs by level">
                {(['all', 'info', 'warn', 'error', 'debug'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`zv-btn zv-btn--xs ${
                      logFilterLevel === lvl ? 'zv-btn--primary' : 'zv-btn--ghost'
                    }`}
                    onClick={() => setLogFilterLevel(lvl)}
                  >
                    {lvl.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Search Box */}
              <div className="zv-canvas-logs-search">
                <input
                  type="search"
                  className="zv-input zv-input--sm"
                  placeholder="Filter logs by message or source..."
                  value={logSearchQuery}
                  onChange={(e) => setLogSearchQuery(e.target.value)}
                  aria-label="Filter logs"
                />
              </div>

              <div className="zv-canvas-logs-meta">
                <span>
                  Showing {filteredLogs.length} of {logs.length} logs
                </span>
              </div>
            </div>

            {/* Logs List Body */}
            <div className="zv-canvas-logs-body">
              {filteredLogs.length === 0 ? (
                <div className="zv-canvas-logs-empty">
                  <span><LogsIcon /></span>
                  <p>No log records matching filter.</p>
                </div>
              ) : (
                <ul className="zv-canvas-logs-list" role="list">
                  {filteredLogs.map((log) => (
                    <li
                      key={log.id}
                      className={`zv-canvas-log-item zv-canvas-log-item--${log.level}`}
                      role="listitem"
                    >
                      <span className="zv-canvas-log-timestamp">
                        {typeof log.timestamp === 'number'
                          ? new Date(log.timestamp).toLocaleTimeString()
                          : String(log.timestamp)}
                      </span>
                      <span className={`zv-log-level-badge zv-log-level-badge--${log.level}`}>
                        {log.level.toUpperCase()}
                      </span>
                      {log.source ? (
                        <span className="zv-canvas-log-source">[{log.source}]</span>
                      ) : null}
                      <span className="zv-canvas-log-message">{log.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
  );
}
