/**
 * Codex Create View
 *
 * Minimalist Codex workspace creation interface with prominent book icon,
 * borderless headline input, and intent selection cards.
 */

import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconAlertTriangle, IconArrowLeft, IconArrowRight, IconBook, IconCheck } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { Codicon } from '@/components/ui/codicon';
import {
  $codexError,
  $isCodexBusy,
  clearCodexError,
  createCodex,
  type CodexScopeMode,
} from '@/store/codex';
import { cn } from '@/lib/utils';

export interface CodexCreateViewProps {
  readonly onCreated: (newCodexId: string) => void;
  readonly onCancel?: () => void;
  readonly initialTitle?: string;
}

interface IntentOption {
  readonly id: string;
  readonly titleKey:
    | 'codex.create.intent.research.title'
    | 'codex.create.intent.engineering.title'
    | 'codex.create.intent.audio.title'
    | 'codex.create.intent.strategy.title';
  readonly descKey:
    | 'codex.create.intent.research.desc'
    | 'codex.create.intent.engineering.desc'
    | 'codex.create.intent.audio.desc'
    | 'codex.create.intent.strategy.desc';
  readonly icon: string;
  readonly scope: CodexScopeMode;
  readonly tags: readonly string[];
}

const INTENT_OPTIONS: readonly IntentOption[] = [
  {
    id: 'research',
    titleKey: 'codex.create.intent.research.title',
    descKey: 'codex.create.intent.research.desc',
    icon: 'lightbulb',
    scope: 'strict_sources',
    tags: ['research', 'grounding'],
  },
  {
    id: 'engineering',
    titleKey: 'codex.create.intent.engineering.title',
    descKey: 'codex.create.intent.engineering.desc',
    icon: 'beaker',
    scope: 'sources_and_agent_web',
    tags: ['engineering', 'code'],
  },
  {
    id: 'audio',
    titleKey: 'codex.create.intent.audio.title',
    descKey: 'codex.create.intent.audio.desc',
    icon: 'mic',
    scope: 'strict_sources',
    tags: ['audio', 'podcast'],
  },
  {
    id: 'strategy',
    titleKey: 'codex.create.intent.strategy.title',
    descKey: 'codex.create.intent.strategy.desc',
    icon: 'mortar-board',
    scope: 'strict_sources',
    tags: ['strategy', 'reports'],
  },
];

export function CodexCreateView({
  onCreated,
  onCancel,
  initialTitle = '',
}: CodexCreateViewProps) {
  const t = useTranslator();
  const isBusy = useStore($isCodexBusy);
  const storeError = useStore($codexError);

  const [title, setTitle] = useState(initialTitle);
  const [selectedIntentId, setSelectedIntentId] = useState<string>('research');
  const [localError, setLocalError] = useState<string | null>(null);

  const selectedIntent = INTENT_OPTIONS.find((i) => i.id === selectedIntentId) ?? INTENT_OPTIONS[0];
  const visibleError = localError ?? storeError;

  const handleCreate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || isBusy) return;

    setLocalError(null);
    clearCodexError();
    try {
      const created = await createCodex({
        title: trimmedTitle,
        description: t(selectedIntent.descKey),
        scopeMode: selectedIntent.scope,
        tags: selectedIntent.tags,
      });
      onCreated(created.id);
    } catch (error: unknown) {
      setLocalError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="relative flex h-full w-full min-h-0 flex-1 flex-col items-center justify-center bg-(--ui-background) px-6 py-12 select-none">
      {onCancel && (
        <div className="absolute top-4 left-5">
          <button
            type="button"
            onClick={onCancel}
            className="flex items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-(--ui-text-secondary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
          >
            <IconArrowLeft className="size-3.5" stroke={2} />
            <span>{t('action.back')}</span>
          </button>
        </div>
      )}

      <div className="flex w-full max-w-2xl flex-col items-center text-center">
        <div className="mb-4 flex items-center justify-center text-foreground/80 transition-transform duration-200 hover:scale-105">
          <IconBook className="size-16 text-foreground/90" stroke={1.5} />
        </div>

        <p className="mb-3 text-base font-normal text-(--ui-text-secondary)">
          {t('codex.create.heading')}
        </p>

        <form onSubmit={(e) => void handleCreate(e)} className="relative mb-8 flex w-full max-w-2xl items-center justify-center">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('codex.create.placeholder')}
            autoFocus
            disabled={isBusy}
            className="w-full border-0 bg-transparent px-14 text-center text-2xl font-semibold tracking-tight text-foreground placeholder:text-(--ui-text-tertiary)/50 focus:outline-hidden sm:text-3xl"
          />

          {title.trim() && (
            <button
              type="submit"
              disabled={isBusy}
              title={t('codex.create.submitTitle')}
              aria-label={t('codex.create.submitTitle')}
              className="absolute right-2 flex size-10 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-all hover:scale-110 active:scale-95 disabled:opacity-50"
            >
              <IconArrowRight className="size-5" stroke={2.5} />
            </button>
          )}
        </form>

        {visibleError && (
          <div
            role="alert"
            className="mb-6 flex w-full max-w-xl items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-left text-xs text-destructive"
          >
            <IconAlertTriangle className="size-4 shrink-0" stroke={2} />
            <span>{visibleError}</span>
          </div>
        )}

        <div className="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {INTENT_OPTIONS.map((intent) => {
            const isSelected = intent.id === selectedIntentId;

            return (
              <button
                key={intent.id}
                type="button"
                onClick={() => setSelectedIntentId(intent.id)}
                className={cn(
                  'relative flex flex-col justify-between rounded-2xl p-4.5 text-left transition-all duration-150',
                  isSelected
                    ? 'border border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-sm ring-1 ring-(--ui-stroke-secondary)/40'
                    : 'border border-transparent bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground',
                )}
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <div className="flex items-center justify-center text-foreground opacity-90">
                    <Codicon name={intent.icon} className="size-5" />
                  </div>

                  {isSelected && (
                    <div className="flex size-4.5 items-center justify-center rounded-full bg-foreground text-background shadow-xs">
                      <IconCheck className="size-3" stroke={3} />
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-foreground">
                    {t(intent.titleKey)}
                  </span>
                  <p className="text-[11px] leading-relaxed text-(--ui-text-tertiary)">
                    {t(intent.descKey)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
