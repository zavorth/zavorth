import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator } from '@zavorth/ui';
import {
  $watchesError,
  $watchesList,
  $watchesLoading,
  addWatch,
  pauseWatch,
  removeWatch,
  resumeWatch,
  type WatchKind,
  type WatchStatus,
  type ZeroTokenWatchItem,
} from '@/core/watches/watchesStore';

export interface WatchesPaneProps {
  readonly className?: string;
}

export const WatchesPane: React.FC<WatchesPaneProps> = ({ className = '' }) => {
  const t = useTranslator();
  const watches = useStore($watchesList);
  const loading = useStore($watchesLoading);
  const error = useStore($watchesError);

  const [kind, setKind] = useState<WatchKind>('file');
  const [target, setTarget] = useState<string>('');
  const [command, setCommand] = useState<string>('');

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;

    await addWatch({
      kind,
      target: target.trim(),
      command: command.trim() || undefined,
    });

    setTarget('');
    setCommand('');
  };

  const getStatusLabel = (status: WatchStatus): string => {
    switch (status) {
      case 'idle':
        return t('watches.statusIdle');
      case 'running':
        return t('watches.statusRunning');
      case 'cooldown':
        return t('watches.statusCooldown');
      case 'paused':
        return t('watches.pause');
    }
  };

  return (
    <div
      className={`flex flex-col h-full bg-zv-canvas text-zv-primary font-sans p-4 overflow-y-auto ${className}`.trim()}
      data-testid="watches-pane"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-zv-line">
        <div className="flex items-center gap-2">
          <Icon name="chrome.activity" size={16} className="text-zv-muted" />
          <h2 className="text-sm font-semibold tracking-tight text-zv-primary">{t('watches.title')}</h2>
        </div>
        <span className="text-xs px-2 py-0.5 rounded-full bg-zv-raised text-zv-muted border border-zv-line-subtle">
          {`0 ${t('common.tokens')}`}
        </span>
      </div>

      {/* Error alert if any */}
      {error && (
        <div
          className="mb-4 p-2.5 rounded-lg bg-zv-raised border border-zv-line text-xs text-zv-secondary flex items-center gap-2"
          role="alert"
        >
          <Icon name="chrome.alert-circle" size={14} className="text-zv-danger shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Inline Add Watch Form */}
      <form
        onSubmit={handleAddSubmit}
        className="mb-6 p-3 rounded-xl bg-zv-raised border border-zv-line flex flex-col gap-2.5"
        data-testid="add-watch-form"
      >
        <div className="flex items-center gap-2">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as WatchKind)}
            className="text-xs rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 focus:outline-none focus:border-zv-line-strong"
            data-testid="watch-kind-select"
          >
            <option value="file">file</option>
            <option value="port">port</option>
            <option value="command">command</option>
          </select>

          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={t('watches.pathPlaceholder')}
            className="flex-1 text-xs rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 placeholder-zv-muted focus:outline-none focus:border-zv-line-strong"
            data-testid="watch-target-input"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder={t('watches.commandPlaceholder')}
            className="flex-1 text-xs rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 placeholder-zv-muted focus:outline-none focus:border-zv-line-strong"
            data-testid="watch-command-input"
          />

          <button
            type="submit"
            disabled={loading || !target.trim()}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md bg-zv-canvas text-zv-primary hover:bg-zv-hover border border-zv-line disabled:opacity-50 transition-colors focus:outline-none cursor-pointer"
            data-testid="add-watch-submit"
          >
            <Icon name="chrome.plus" size={13} />
            <span>{t('watches.addWatch')}</span>
          </button>
        </div>
      </form>

      {/* Watches List or Empty State */}
      <div className="flex-1 flex flex-col gap-2">
        {watches.length === 0 ? (
          <div
            className="flex-1 flex flex-col items-center justify-center py-12 text-center text-zv-muted"
            data-testid="watches-empty"
          >
            <Icon name="chrome.clock" size={24} className="mb-2 opacity-40" />
            <p className="text-xs font-normal max-w-[240px]">{t('watches.empty')}</p>
          </div>
        ) : (
          watches.map((watch: ZeroTokenWatchItem) => (
            <div
              key={watch.id}
              className="flex items-center justify-between p-3 rounded-lg bg-zv-raised border border-zv-line-subtle hover:border-zv-line transition-colors"
              data-testid={`watch-item-${watch.id}`}
            >
              <div className="flex flex-col gap-1 min-w-0 pr-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-zv-sunken text-zv-muted border border-zv-line-subtle">
                    {watch.kind}
                  </span>
                  <span className="text-xs font-mono font-medium truncate text-zv-primary" title={watch.target}>
                    {watch.target}
                  </span>
                </div>

                {watch.command && (
                  <span className="text-[11px] font-mono text-zv-muted truncate">
                    $ {watch.command}
                  </span>
                )}

                <div className="flex items-center gap-2 mt-1 text-[11px] text-zv-muted">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      watch.status === 'running'
                        ? 'text-zv-primary'
                        : watch.status === 'paused'
                        ? 'opacity-60'
                        : ''
                    }`}
                  >
                    {getStatusLabel(watch.status)}
                  </span>
                  <span>•</span>
                  <span>{watch.wakeCount} wakes</span>
                  <span>•</span>
                  <span>{watch.tokensSpent} {t('common.tokens')}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1 shrink-0">
                {watch.status === 'paused' ? (
                  <button
                    type="button"
                    onClick={() => void resumeWatch(watch.id)}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                    title={t('watches.resume')}
                    aria-label={t('watches.resume')}
                    data-testid={`resume-watch-${watch.id}`}
                  >
                    <Icon name="chrome.player-play" size={13} />
                    <span>{t('watches.resume')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void pauseWatch(watch.id)}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                    title={t('watches.pause')}
                    aria-label={t('watches.pause')}
                    data-testid={`pause-watch-${watch.id}`}
                  >
                    <Icon name="chrome.player-stop" size={13} />
                    <span>{t('watches.pause')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void removeWatch(watch.id)}
                  className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  title={t('watches.remove')}
                  aria-label={t('watches.remove')}
                  data-testid={`remove-watch-${watch.id}`}
                >
                  <Icon name="chrome.trash" size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
