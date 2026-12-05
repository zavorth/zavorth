import React, { useCallback, useEffect, useState } from 'react';
import { IconCircleDot, IconDeviceDesktop, IconHandStop, IconPlayerPlay, IconRefresh } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson, resolveGatewayHttpOrigin } from '@/core/gateway/gatewayHttpClient';

interface WatchRunItem {
  readonly id?: string;
  readonly runId?: string;
  readonly status?: string;
  readonly objective?: string;
  readonly targetWindow?: string;
  readonly updatedAt?: string;
}

interface WatchRunsResponse {
  readonly runs?: readonly WatchRunItem[];
}

export const BrowserWatchSurface: React.FC = () => {
  const t = useTranslator();
  const [runs, setRuns] = useState<readonly WatchRunItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [frameNonce, setFrameNonce] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const [isTakenOver, setIsTakenOver] = useState(false);
  const [isTeaching, setIsTeaching] = useState(false);
  const [controlNotice, setControlNotice] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    setError(null);
    setImageFailed(false);
    const res = await fetchGatewayHttpJson<WatchRunsResponse>('/api/web/watch-mode/runs?limit=5');
    if (res.ok && Array.isArray(res.data?.runs)) {
      setRuns(res.data.runs);
    } else if (!res.ok) {
      setRuns([]);
      setError(res.error ?? t('statusbar.state.unavailable'));
    } else {
      setRuns([]);
    }
    setLoading(false);
    setFrameNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const activeRun = runs[0];
  const activeRunId = activeRun?.runId || activeRun?.id || '';
  const screenshotUrl = activeRunId
    ? `${resolveGatewayHttpOrigin()}/api/web/watch-mode/runs/${encodeURIComponent(activeRunId)}/screenshot?t=${frameNonce}`
    : '';

  const handleToggleTakeover = async () => {
    const next = !isTakenOver;
    setIsTakenOver(next);
    setControlNotice(null);
    if (!activeRunId) return;
    const endpoint = next ? 'takeover' : 'resume';
    const res = await fetchGatewayHttpJson(
      `/api/web/watch-mode/runs/${encodeURIComponent(activeRunId)}/${endpoint}`,
      { method: 'POST' },
    );
    if (!res.ok) {
      setControlNotice(res.error ?? t('statusbar.state.unavailable'));
    }
  };

  const handleToggleTeaching = async () => {
    const next = !isTeaching;
    setIsTeaching(next);
    setControlNotice(null);
    if (!activeRunId) return;
    const res = await fetchGatewayHttpJson(
      `/api/web/watch-mode/runs/${encodeURIComponent(activeRunId)}/teach`,
      { method: 'POST', body: JSON.stringify({ recording: next }) },
    );
    if (!res.ok) {
      setControlNotice(res.error ?? t('statusbar.state.unavailable'));
    }
  };

  return (
    <div
      data-testid="browser-watch-surface"
      className="flex-1 flex flex-col min-h-0 bg-zv-canvas text-zv-primary overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-zv-line bg-zv-sunken/50 flex items-center justify-between gap-2 text-[11px] text-zv-muted shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <IconDeviceDesktop size={13} className="text-zv-accent shrink-0" />
          <span className="truncate font-medium text-zv-secondary">
            {activeRun?.objective || activeRun?.targetWindow || t('blocoC.browser.liveAvailable')}
          </span>
          {activeRun?.status ? (
            <span className="px-1.5 py-0.5 rounded bg-zv-raised border border-zv-line text-[10px]">
              {activeRun.status}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="browser-takeover-btn"
            onClick={() => void handleToggleTakeover()}
            className={`h-6 px-2 rounded border text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
              isTakenOver
                ? 'border-zv-accent bg-zv-accent/15 text-zv-accent'
                : 'border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-secondary hover:text-zv-primary'
            }`}
          >
            {isTakenOver ? <IconPlayerPlay size={11} /> : <IconHandStop size={11} />}
            <span>{isTakenOver ? t('schedule.resume') : t('blocoC.browser.takeControl')}</span>
          </button>
          <button
            type="button"
            data-testid="browser-teach-btn"
            onClick={() => void handleToggleTeaching()}
            className={`h-6 px-2 rounded border text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
              isTeaching
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-500'
                : 'border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-secondary hover:text-zv-primary'
            }`}
          >
            <IconCircleDot size={11} className={isTeaching ? 'animate-pulse' : ''} />
            <span>{t('blocoC.browser.teach')}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadRuns()}
            disabled={loading}
            className="h-6 px-2 rounded border border-zv-line bg-zv-raised hover:bg-zv-hover text-[11px] text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <IconRefresh size={11} className={loading ? 'animate-spin' : ''} />
            <span>{t('blocoC.browser.liveRefresh')}</span>
          </button>
        </div>
      </div>
      {controlNotice && (
        <div className="px-3 py-1 border-b border-zv-line bg-zv-raised text-[11px] text-zv-muted">
          {controlNotice}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto p-4 flex items-center justify-center">
        {activeRunId && screenshotUrl && !imageFailed ? (
          <img
            src={screenshotUrl}
            alt={activeRun?.objective || t('blocoC.browser.liveAvailable')}
            onError={() => setImageFailed(true)}
            className="max-w-full max-h-full rounded-lg border border-zv-line shadow-lg object-contain"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center gap-2 text-zv-muted max-w-xs">
            <IconDeviceDesktop size={28} className="opacity-45" />
            {activeRun?.objective ? (
              <p className="text-[12.5px] font-medium text-zv-primary">{activeRun.objective}</p>
            ) : null}
            <p className="text-[12px] text-zv-secondary">{t('blocoC.browser.liveEmpty')}</p>
            {error ? <p className="text-[11px] font-mono text-zv-muted">{error}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
};
