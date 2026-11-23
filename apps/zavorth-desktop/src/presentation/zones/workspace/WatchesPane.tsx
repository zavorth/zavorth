import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator, type MessageKey } from '@zavorth/ui';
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

interface WatchTemplate {
  readonly id: string;
  readonly labelKey: MessageKey;
  readonly kind: WatchKind;
  readonly target: string;
  readonly command?: string;
}

const WATCH_TEMPLATES: readonly WatchTemplate[] = [
  {
    id: 'tests-on-save',
    labelKey: 'watches.templateTestsOnSave',
    kind: 'file',
    target: 'src/**/*.{ts,tsx}',
    command: 'bun test',
  },
  {
    id: 'typecheck-on-save',
    labelKey: 'watches.templateTypecheckOnSave',
    kind: 'file',
    target: '**/*.{ts,tsx}',
    command: 'npx tsc --noEmit',
  },
  {
    id: 'check-port-5173',
    labelKey: 'watches.templateCheckPort5173',
    kind: 'port',
    target: '5173',
  },
];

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

    const created = await addWatch({
      kind,
      target: target.trim(),
      command: command.trim() || undefined,
    });

    if (created) {
      setTarget('');
      setCommand('');
    }
  };

  const handleApplyTemplate = async (tpl: WatchTemplate) => {
    setKind(tpl.kind);
    setTarget(tpl.target);
    setCommand(tpl.command ?? '');

    const created = await addWatch({
      kind: tpl.kind,
      target: tpl.target,
      command: tpl.command,
    });

    if (created) {
      setTarget('');
      setCommand('');
    }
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

  const kindOptions: readonly { readonly value: WatchKind; readonly label: string }[] = [
    { value: 'file', label: t('watches.kindFiles') },
    { value: 'port', label: t('watches.kindPort') },
    { value: 'command', label: t('watches.kindCommand') },
  ];

  const targetPlaceholder =
    kind === 'port'
      ? t('watches.targetPlaceholderPort')
      : kind === 'command'
      ? t('watches.targetPlaceholderCommand')
      : t('watches.pathPlaceholder');

  const commandPlaceholder =
    kind === 'port'
      ? t('watches.commandPlaceholderOptional')
      : t('watches.commandPlaceholder');

  return (
    <div
      className={`flex flex-col h-full bg-zv-canvas text-zv-primary font-sans p-4 overflow-y-auto ${className}`.trim()}
      data-testid="watches-pane"
    >
      {/* Header */}
      <div className="pb-3 mb-4 border-b border-zv-line">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="chrome.activity" size={16} className="text-zv-muted shrink-0" />
            <h2 className="text-sm font-semibold tracking-tight text-zv-primary truncate">
              {t('watches.autoRunTitle')}
            </h2>
          </div>
          <span className="text-xs px-2 py-0.5 rounded-full bg-zv-raised text-zv-muted border border-zv-line-subtle shrink-0">
            {`0 ${t('common.tokens')}`}
          </span>
        </div>
        <p className="mt-1.5 text-[11.5px] text-zv-muted leading-relaxed">
          {t('watches.subtitle')}
        </p>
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
        className="mb-5 p-3 rounded-xl bg-zv-raised border border-zv-line flex flex-col gap-2.5"
        data-testid="add-watch-form"
      >
        {/* Segmented Kind Pills + Quick Templates */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label={t('watches.kindLabel')}
            className="inline-flex items-center p-0.5 rounded-lg bg-zv-canvas border border-zv-line"
            data-testid="watch-kind-pills"
          >
            {kindOptions.map((opt) => {
              const isSelected = kind === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setKind(opt.value)}
                  aria-pressed={isSelected}
                  data-testid={`watch-kind-${opt.value}`}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised text-zv-primary shadow-xs'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1" data-testid="watch-quick-templates">
            {WATCH_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                disabled={loading}
                onClick={() => void handleApplyTemplate(tpl)}
                data-testid={`watch-template-${tpl.id}`}
                className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-zv-canvas hover:bg-zv-hover text-zv-secondary hover:text-zv-primary border border-zv-line-subtle transition-colors disabled:opacity-50 cursor-pointer"
              >
                {t(tpl.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder={targetPlaceholder}
          className="w-full text-xs rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 placeholder-zv-muted focus:outline-none focus:border-zv-line-strong"
          data-testid="watch-target-input"
        />

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder={commandPlaceholder}
            className="flex-1 text-xs rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 placeholder-zv-muted focus:outline-none focus:border-zv-line-strong"
            data-testid="watch-command-input"
          />

          <button
            type="submit"
            disabled={loading || !target.trim()}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md bg-zv-canvas text-zv-primary hover:bg-zv-hover border border-zv-line disabled:opacity-50 transition-colors focus:outline-none cursor-pointer shrink-0"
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
