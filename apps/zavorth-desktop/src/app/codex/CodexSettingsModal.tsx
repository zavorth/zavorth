/**
 * Codex Settings Modal
 *
 * Dedicated notebook customization modal persisted to Gateway SQLite companion state:
 * - Notebook Name & Description
 * - Response Tone & System Directives
 * - Default Synthesis Language
 * - Inline two-step Delete confirmation
 */

import React, { useEffect, useState } from 'react';
import { IconAlertTriangle, IconSettings, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  deleteCodex,
  updateCodexSettings,
  type CodexLanguage,
  type CodexTone,
  type CodexWorkspaceItem,
} from '@/store/codex';
import { cn } from '@/lib/utils';

export interface CodexSettingsModalProps {
  readonly codex: CodexWorkspaceItem;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onDeleted?: () => void;
}

export function CodexSettingsModal({
  codex,
  isOpen,
  onClose,
  onDeleted,
}: CodexSettingsModalProps) {
  const t = useTranslator();
  const [title, setTitle] = useState(codex.title);
  const [description, setDescription] = useState(codex.description);
  const [customInstructions, setCustomInstructions] = useState(codex.customInstructions ?? '');
  const [language, setLanguage] = useState<CodexLanguage>(codex.language ?? 'en');
  const [tone, setTone] = useState<CodexTone>(codex.tone ?? 'executive');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(codex.title);
    setDescription(codex.description);
    setCustomInstructions(codex.customInstructions ?? '');
    setLanguage(codex.language ?? 'en');
    setTone(codex.tone ?? 'executive');
    setConfirmingDelete(false);
    setErrorMessage(null);
  }, [codex, isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await updateCodexSettings(codex.id, {
        title: title.trim() || codex.title,
        description: description.trim() || codex.description,
        customInstructions,
        tone,
        language,
      });
      onClose();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await deleteCodex(codex.id);
      onClose();
      onDeleted?.();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs select-none">
      <div className="animate-in fade-in zoom-in-95 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl duration-150">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/30 px-6">
          <div className="flex items-center gap-2.5">
            <IconSettings className="size-4.5 text-foreground" stroke={2} />
            <div className="flex flex-col">
              <h2 className="text-sm font-semibold text-foreground">{t('codex.settings.title')}</h2>
              <span className="text-[11px] text-(--ui-text-tertiary)">{t('codex.settings.subtitle')}</span>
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

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-foreground">
                {t('codex.settings.nameLabel')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-foreground">
                {t('codex.settings.descLabel')}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-foreground">
              {t('codex.settings.toneLabel')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'concise', label: t('codex.settings.toneConcise') },
                  { id: 'executive', label: t('codex.settings.toneExecutive') },
                  { id: 'detailed', label: t('codex.settings.toneDetailed') },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTone(item.id)}
                  className={cn(
                    'rounded-xl border p-2.5 text-center text-xs font-medium transition-all',
                    tone === item.id
                      ? 'border-foreground bg-foreground font-semibold text-background shadow-2xs'
                      : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:text-foreground',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-foreground">
              {t('codex.settings.languageLabel')}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as CodexLanguage)}
              className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
            >
              <option value="en">{t('codex.lang.en')}</option>
              <option value="pt">{t('codex.lang.pt')}</option>
              <option value="es">{t('codex.lang.es')}</option>
              <option value="fr">{t('codex.lang.fr')}</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-foreground">
                {t('codex.settings.customInstructionsLabel')}
              </label>
              <span className="text-[10px] text-(--ui-text-tertiary)">
                {t('codex.settings.customInstructionsHint')}
              </span>
            </div>
            <textarea
              rows={3}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              className="resize-none rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-3 text-xs leading-relaxed text-foreground focus:border-foreground focus:outline-hidden"
            />
          </div>

          <div className="mt-2 flex flex-col gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-destructive">
                  {t('codex.settings.dangerTitle')}
                </span>
                <span className="text-[11px] text-(--ui-text-tertiary)">
                  {t('codex.settings.dangerDesc')}
                </span>
              </div>
              {!confirmingDelete && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setConfirmingDelete(true)}
                  className="shrink-0 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50"
                >
                  {t('codex.settings.deleteConfirmButton')}
                </button>
              )}
            </div>

            {confirmingDelete && (
              <div className="flex flex-col gap-2 border-t border-destructive/20 pt-2.5">
                <p className="text-xs text-destructive">{t('codex.settings.deleteConfirm')}</p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded-lg px-3 py-1 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
                  >
                    {t('action.cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleDelete()}
                    className="rounded-lg bg-destructive px-3 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {t('codex.settings.deleteConfirmButton')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <IconAlertTriangle className="mt-0.5 size-3.5 shrink-0" stroke={2} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="flex h-13 shrink-0 items-center justify-end gap-2 border-t border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/20 px-6">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="rounded-xl px-4 py-1.5 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
          >
            {t('action.cancel')}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-foreground px-4 py-1.5 text-xs font-medium text-background shadow-xs hover:opacity-90 disabled:opacity-50"
          >
            {isSaving ? t('common.loading') : t('codex.settings.saveChanges')}
          </button>
        </div>
      </div>
    </div>
  );
}
