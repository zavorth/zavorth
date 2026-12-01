/**
 * Codex Customize Artifact Modal
 *
 * Pre-generation configuration dialog for synthesized artifacts:
 * - Duration selector cards
 * - Production language dropdown
 * - Dialogue style format selector (for audio overviews)
 * - Optional synthesis focus directive
 */

import React, { useState } from 'react';
import { IconAdjustmentsHorizontal, IconBook, IconPlus, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { StudioArtifactType } from '@/store/codex';
import { cn } from '@/lib/utils';

export type ArtifactKind = StudioArtifactType;

export interface CodexCustomizeArtifactModalProps {
  readonly isOpen: boolean;
  readonly type: ArtifactKind;
  readonly activeSourcesCount: number;
  readonly activeSourceNames: string;
  readonly onClose: () => void;
  readonly onGenerate: (config: {
    readonly duration: 'short' | 'default' | 'detailed';
    readonly language: string;
    readonly style: string;
    readonly focusPrompt: string;
  }) => void;
}

export function CodexCustomizeArtifactModal({
  isOpen,
  type,
  activeSourcesCount,
  activeSourceNames,
  onClose,
  onGenerate,
}: CodexCustomizeArtifactModalProps) {
  const t = useTranslator();
  const [duration, setDuration] = useState<'short' | 'default' | 'detailed'>('default');
  const [language, setLanguage] = useState<string>('en');
  const [style, setStyle] = useState<string>('debate');
  const [focusPrompt, setFocusPrompt] = useState('');

  if (!isOpen) return null;

  const typeTitles: Record<ArtifactKind, string> = {
    audio_overview: t('codex.studio.audioOverview'),
    slide_deck: t('codex.studio.slideDeck'),
    mind_map: t('codex.studio.mindMap'),
    report: t('codex.studio.report'),
    flashcards: t('codex.studio.typeFlashcards'),
    quiz: t('codex.studio.typeQuiz'),
    data_table: t('codex.studio.typeDataTable'),
  };

  const durationOptions: readonly {
    readonly id: 'short' | 'default' | 'detailed';
    readonly label: string;
    readonly desc: string;
    readonly sub: string;
  }[] =
    type === 'audio_overview'
      ? [
          {
            id: 'short',
            label: t('codex.customize.durShortLabel'),
            desc: t('codex.customize.timeShort'),
            sub: t('codex.customize.durShortSub'),
          },
          {
            id: 'default',
            label: t('codex.customize.durDefaultLabel'),
            desc: t('codex.customize.timeDefault'),
            sub: t('codex.customize.durDefaultSub'),
          },
          {
            id: 'detailed',
            label: t('codex.customize.durDetailedLabel'),
            desc: t('codex.customize.timeDetailed'),
            sub: t('codex.customize.durDetailedSub'),
          },
        ]
      : [
          {
            id: 'short',
            label: t('codex.customize.durShortLabel'),
            desc: t('codex.customize.slidesShort'),
            sub: t('codex.customize.durShortSub'),
          },
          {
            id: 'default',
            label: t('codex.customize.durDefaultLabel'),
            desc: t('codex.customize.slidesDefault'),
            sub: t('codex.customize.durDefaultSub'),
          },
          {
            id: 'detailed',
            label: t('codex.customize.durDetailedLabel'),
            desc: t('codex.customize.slidesDetailed'),
            sub: t('codex.customize.durDetailedSub'),
          },
        ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerate({
      duration,
      language,
      style,
      focusPrompt: focusPrompt.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs select-none">
      <div className="animate-in fade-in zoom-in-95 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl duration-150">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/30 px-6">
          <div className="flex items-center gap-2.5">
            <IconAdjustmentsHorizontal className="size-4.5 text-foreground" stroke={2} />
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">{typeTitles[type]}</h2>
              <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2 py-0.5 text-[10px] font-medium text-(--ui-text-secondary)">
                {t('codex.customize.badge')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('action.close')}
            className="rounded-lg p-1.5 text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground"
          >
            <IconX className="size-4" stroke={2} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="flex items-center justify-between rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/40 px-4 py-3">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="flex size-6 items-center justify-center rounded-lg bg-foreground/10 text-foreground">
                <IconBook className="size-3.5" stroke={2} />
              </span>
              <div className="flex flex-col">
                <span className="font-semibold text-foreground">
                  {t('codex.customize.activeSources', { count: activeSourcesCount })}
                </span>
                <span className="text-[10px] text-(--ui-text-tertiary)">
                  {t('codex.customize.documentBase')}
                </span>
              </div>
            </div>
            <span
              className="max-w-[240px] truncate rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 py-1 font-mono text-[11px] text-(--ui-text-secondary)"
              title={activeSourceNames}
            >
              {activeSourceNames}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-foreground">
              {t('codex.customize.durationLabel')}
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {durationOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDuration(opt.id)}
                  className={cn(
                    'flex flex-col items-start rounded-xl border p-3 text-left transition-all',
                    duration === opt.id
                      ? 'border-foreground bg-foreground font-semibold text-background shadow-xs'
                      : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground',
                  )}
                >
                  <span className="text-xs">{opt.label}</span>
                  <span
                    className={cn(
                      'mt-0.5 font-mono text-[11px]',
                      duration === opt.id ? 'text-background/90' : 'text-foreground',
                    )}
                  >
                    {opt.desc}
                  </span>
                  <span
                    className={cn(
                      'mt-1 text-[9px]',
                      duration === opt.id ? 'text-background/70' : 'text-(--ui-text-tertiary)',
                    )}
                  >
                    {opt.sub}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground">
              {t('codex.customize.languageLabel')}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
            >
              <option value="en">{t('codex.lang.en')}</option>
              <option value="pt">{t('codex.lang.pt')}</option>
              <option value="es">{t('codex.lang.es')}</option>
              <option value="fr">{t('codex.lang.fr')}</option>
            </select>
          </div>

          {type === 'audio_overview' && (
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-foreground">
                {t('codex.customize.dialogueFormat')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'debate',
                      label: t('codex.customize.formatDebate'),
                      desc: t('codex.customize.formatDebateDesc'),
                    },
                    {
                      id: 'lecture',
                      label: t('codex.customize.formatLecture'),
                      desc: t('codex.customize.formatLectureDesc'),
                    },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStyle(s.id)}
                    className={cn(
                      'flex flex-col items-start rounded-xl border p-2.5 text-left transition-all',
                      style === s.id
                        ? 'border-foreground bg-foreground font-semibold text-background shadow-xs'
                        : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:text-foreground',
                    )}
                  >
                    <span className="text-xs">{s.label}</span>
                    <span
                      className={cn(
                        'mt-0.5 text-[10px]',
                        style === s.id ? 'text-background/80' : 'text-(--ui-text-tertiary)',
                      )}
                    >
                      {s.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">
                {t('codex.customize.focusLabel')}
              </label>
              <span className="text-[10px] text-(--ui-text-tertiary)">
                {t('codex.customize.focusHint')}
              </span>
            </div>
            <textarea
              rows={3}
              value={focusPrompt}
              onChange={(e) => setFocusPrompt(e.target.value)}
              placeholder={t('codex.customize.focusPlaceholder')}
              className="resize-none rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-3 text-xs leading-relaxed text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
            />
          </div>

          <div className="mt-1 flex items-center justify-end gap-2 border-t border-(--ui-stroke-tertiary)/60 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-foreground px-5 py-2 text-xs font-medium text-background shadow-xs transition-opacity hover:opacity-90"
            >
              <IconPlus className="size-3.5" stroke={2.5} />
              <span>{t('codex.customize.generate')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
