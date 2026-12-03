import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconPlayerPause, IconPlayerPlay, IconTrash } from '@tabler/icons-react';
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

interface WatchStarter {
  readonly id: string;
  readonly labelKey: MessageKey;
  readonly kind: WatchKind;
  readonly target: string;
  readonly command?: string;
  readonly detailText?: string;
  readonly detailKey?: MessageKey;
}

const WATCH_STARTERS: readonly WatchStarter[] = [
  {
    id: 'tests-on-save',
    labelKey: 'watches.starterTests',
    kind: 'file',
    target: 'src/**/*',
    command: 'npm test',
    detailText: 'src/**/* -> npm test',
  },
  {
    id: 'typecheck-on-save',
    labelKey: 'watches.starterTypecheck',
    kind: 'file',
    target: 'src/**/*.ts',
    command: 'npx tsc --noEmit',
    detailText: 'src/**/*.ts -> npx tsc --noEmit',
  },
  {
    id: 'check-port-5173',
    labelKey: 'watches.starterPort',
    kind: 'port',
    target: '5173',
    detailKey: 'watches.starterPortDetail',
  },
];

const STATUS_DOT_CLASSES: Readonly<Record<WatchStatus, string>> = {
  running: 'bg-zv-accent-solid animate-pulse',
  idle: 'bg-zv-success-solid',
  cooldown: 'bg-zv-warning-solid',
  paused: 'bg-zv-muted/45',
};

function formatWatchTarget(watch: ZeroTokenWatchItem): string {
  if (watch.kind === 'port' && !watch.target.startsWith(':')) {
    return `:${watch.target}`;
  }
  return watch.target;
}

export interface WatchesPaneProps {
  readonly className?: string;
}

export const WatchesPane: React.FC<WatchesPaneProps> = ({ className = '' }) => {
  const t = useTranslator();
  const watches = useStore($watchesList);
  const loading = useStore($watchesLoading);
  const error = useStore($watchesError);

  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [kind, setKind] = useState<WatchKind>('file');
  const [target, setTarget] = useState<string>('');
  const [command, setCommand] = useState<string>('');

  const handleToggleForm = () => {
    setIsFormOpen((prev) => !prev);
  };

  const handleCancelForm = () => {
    setTarget('');
    setCommand('');
    setIsFormOpen(false);
  };

  const handleAddSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedTarget = target.trim();
    if (!trimmedTarget) return;

    const created = await addWatch({
      kind,
      target: trimmedTarget,
      command: command.trim() || undefined,
    });

    if (created) {
      setTarget('');
      setCommand('');
      setIsFormOpen(false);
    }
  };

  const handleApplyStarter = async (starter: WatchStarter) => {
    await addWatch({
      kind: starter.kind,
      target: starter.target,
      command: starter.command,
    });
  };

  const getKindTag = (watchKind: WatchKind): string => {
    switch (watchKind) {
      case 'file':
        return t('watches.tagFile');
      case 'port':
        return t('watches.tagPort');
      case 'command':
        return t('watches.tagCmd');
    }
  };

  const getStatusLabel = (status: WatchStatus): string => {
    switch (status) {
      case 'idle':
        return t('watches.statusIdleShort');
      case 'running':
        return t('watches.statusRunningShort');
      case 'cooldown':
        return t('watches.statusCooldown');
      case 'paused':
        return t('watches.statusPaused');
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
      className={`flex flex-col h-full bg-zv-canvas text-zv-primary font-sans overflow-hidden ${className}`.trim()}
      data-testid="watches-pane"
    >
      {/* Minimal Header */}
      <div className="h-9 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Icon name="chrome.activity" size={14} className="text-zv-muted shrink-0" />
          <h2 className="text-[12px] font-medium text-zv-primary truncate">
            {t('watches.tabLabel')}
          </h2>
          <span className="text-[11px] text-zv-muted shrink-0">
            {`0 ${t('common.tokens')}`}
          </span>
        </div>

        <button
          type="button"
          onClick={handleToggleForm}
          aria-expanded={isFormOpen}
          data-testid="watches-toggle-form-btn"
          className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
            isFormOpen
              ? 'bg-zv-hover text-zv-primary'
              : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
          }`}
        >
          {t('common.new')}
        </button>
      </div>

      {/* Inline Error */}
      {error && (
        <div
          className="px-3 py-2 border-b border-zv-line bg-zv-danger-soft text-[11.5px] text-zv-danger flex items-center gap-2 shrink-0"
          role="alert"
        >
          <Icon name="chrome.alert-circle" size={13} className="shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {/* Collapsible New-Watcher Form */}
      {isFormOpen && (
        <form
          onSubmit={handleAddSubmit}
          className="px-3 py-2.5 border-b border-zv-line bg-zv-raised/50 flex flex-col gap-2 shrink-0"
          data-testid="add-watch-form"
        >
          <div
            role="group"
            aria-label={t('watches.kindLabel')}
            className="inline-flex items-center self-start p-0.5 rounded-md bg-zv-canvas border border-zv-line"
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
                  className={`px-2.5 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-zv-raised text-zv-primary'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={targetPlaceholder}
            className="w-full text-[12px] font-mono rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 placeholder:text-zv-muted focus:outline-none focus:border-zv-line-strong"
            data-testid="watch-target-input"
          />

          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder={commandPlaceholder}
            className="w-full text-[12px] font-mono rounded-md bg-zv-canvas text-zv-primary border border-zv-line px-2.5 py-1.5 placeholder:text-zv-muted focus:outline-none focus:border-zv-line-strong"
            data-testid="watch-command-input"
          />

          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={handleCancelForm}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              data-testid="add-watch-cancel"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              disabled={loading || !target.trim()}
              className="px-3 py-1 rounded-md text-[11px] font-medium bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover disabled:opacity-40 transition-colors cursor-pointer"
              data-testid="add-watch-submit"
            >
              {t('action.add')}
            </button>
          </div>
        </form>
      )}

      {/* Body: Empty State or Watch List */}
      <div className="flex-1 flex flex-col overflow-y-auto">
        {watches.length === 0 && !isFormOpen ? (
          <div
            className="flex-1 flex flex-col justify-center px-4 py-6 max-w-[440px] mx-auto w-full"
            data-testid="watches-empty"
          >
            <p className="text-[12px] text-zv-muted leading-relaxed mb-3.5">
              {t('watches.emptyDescription')}
            </p>

            <div className="flex flex-col gap-1.5">
              {WATCH_STARTERS.map((starter) => {
                const detail = starter.detailKey
                  ? t(starter.detailKey, { port: starter.target })
                  : starter.detailText;
                return (
                  <button
                    key={starter.id}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleApplyStarter(starter)}
                    data-testid={`watch-template-${starter.id}`}
                    className="group w-full px-3 py-2 rounded-lg bg-zv-raised/40 hover:bg-zv-hover border border-zv-line text-left flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span className="text-[12px] text-zv-secondary group-hover:text-zv-primary truncate">
                      {t(starter.labelKey)}
                    </span>
                    {detail && (
                      <span className="text-[11px] font-mono text-zv-muted truncate shrink-0 max-w-[48%]">
                        {detail}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setIsFormOpen(true)}
              data-testid="watches-custom-btn"
              className="mt-2.5 self-start px-1.5 py-1 rounded-md text-[11.5px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {t('watches.customWatcher')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-zv-line-subtle">
            {watches.map((watch: ZeroTokenWatchItem) => {
              const displayTarget = formatWatchTarget(watch);
              const secondaryCommand =
                watch.command || (watch.kind === 'port' ? t('watches.portCheckLabel') : '—');
              const isPaused = watch.status === 'paused';

              return (
                <div
                  key={watch.id}
                  className="group px-3 py-2 hover:bg-zv-hover/40 transition-colors"
                  data-testid={`watch-item-${watch.id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT_CLASSES[watch.status]}`}
                        aria-hidden="true"
                      />
                      <span
                        className="text-[12px] font-mono font-medium text-zv-primary truncate"
                        title={watch.target}
                      >
                        {displayTarget}
                      </span>
                      <span className="text-[10px] font-mono text-zv-muted px-1.5 py-0.5 rounded bg-zv-sunken shrink-0">
                        {getKindTag(watch.kind)}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      {isPaused ? (
                        <button
                          type="button"
                          onClick={() => void resumeWatch(watch.id)}
                          className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                          title={t('watches.resume')}
                          aria-label={t('watches.resume')}
                          data-testid={`resume-watch-${watch.id}`}
                        >
                          <IconPlayerPlay size={13} stroke={1.6} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void pauseWatch(watch.id)}
                          className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                          title={t('watches.pause')}
                          aria-label={t('watches.pause')}
                          data-testid={`pause-watch-${watch.id}`}
                        >
                          <IconPlayerPause size={13} stroke={1.6} />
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
                        <IconTrash size={13} stroke={1.6} />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 mt-0.5 pl-3.5 text-[11px]">
                    <span className="font-mono text-zv-muted truncate" title={secondaryCommand}>
                      {secondaryCommand}
                    </span>
                    <span
                      className={`shrink-0 ${
                        watch.status === 'running'
                          ? 'text-zv-primary font-medium'
                          : isPaused
                          ? 'text-zv-muted opacity-65'
                          : 'text-zv-muted'
                      }`}
                    >
                      {getStatusLabel(watch.status)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
