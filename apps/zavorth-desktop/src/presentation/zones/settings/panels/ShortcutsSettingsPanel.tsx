import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  ACTION_CATEGORIES,
  KEYBIND_READONLY,
  comboFromEvent,
  comboTokens,
  defaultActionRegistry,
  type ActionCategory,
  type RegisteredAction,
} from '@zavorth/core';
import { KbdGroup, TipKeybindLabel, useToast, useTranslator } from '@zavorth/ui';
import type { TranslationKey } from '@zavorth/ui/i18n';
import {
  keybindsVersionStore,
  rebindDesktopAction,
  resetAllDesktopActions,
  resetDesktopAction,
} from '@/core/keybinds/DesktopKeybindsBus';
import { CompanionShortcutControl } from './CompanionShortcutControl';

export const ShortcutsSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const toast = useToast();
  const version = useStore(keybindsVersionStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [recordingActionId, setRecordingActionId] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);

  const allActions = useMemo(() => {
    void version;
    return defaultActionRegistry.list();
  }, [version]);

  const filteredActions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allActions;
    return allActions.filter(
      (action) =>
        action.id.toLowerCase().includes(q) ||
        (action.label?.toLowerCase().includes(q) ?? false) ||
        action.category.toLowerCase().includes(q) ||
        action.activeCombos.some((c) => c.toLowerCase().includes(q))
    );
  }, [allActions, searchQuery]);

  const grouped = useMemo(() => {
    const map = new Map<ActionCategory, RegisteredAction[]>();
    for (const cat of ACTION_CATEGORIES) {
      const items = filteredActions.filter((a) => a.category === cat);
      if (items.length > 0) {
        map.set(cat, items);
      }
    }
    return map;
  }, [filteredActions]);

  useEffect(() => {
    if (!recordingActionId) return;

    const handleRecordKeyDown = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingActionId(null);
        return;
      }

      const combo = comboFromEvent(e);
      if (!combo) return;

      const conflicts = rebindDesktopAction(recordingActionId, [combo]);
      setRecordingActionId(null);

      if (conflicts.length > 0) {
        const message = t('settings.shortcuts.conflict', { combo, conflicts: conflicts.join(', ') });
        setConflictNotice(message);
        toast.warning?.(message);
      } else {
        setConflictNotice(null);
      }
    };

    window.addEventListener('keydown', handleRecordKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleRecordKeyDown, { capture: true });
    };
  }, [recordingActionId, toast]);

  return (
    <div
      data-testid="shortcuts-settings-panel"
      className="flex flex-col gap-5 p-6 overflow-y-auto max-h-[640px]"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--zv-alias-text-primary)]">
            {t('settings.shortcuts.title')}
          </h2>
          <p className="text-sm text-[var(--zv-alias-text-muted)] mt-1">
            {t('settings.shortcuts.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="shortcuts-reset-all"
          onClick={() => {
            resetAllDesktopActions();
            setConflictNotice(null);
          }}
          className="px-2.5 py-1 text-xs rounded border border-[var(--zv-alias-border-default)] text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
        >
          {t('settings.shortcuts.resetAll')}
        </button>
      </div>

      {/* Search bar */}
      <input
        type="text"
        data-testid="shortcuts-search-input"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder={t('settings.shortcuts.filterPlaceholder')}
        className="w-full px-3 py-1.5 text-xs rounded-md bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-default)] text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] focus:outline-none focus:border-[var(--zv-alias-focus-ring)]"
      />

      {conflictNotice && (
        <div
          role="alert"
          data-testid="shortcuts-conflict-banner"
          className="px-3 py-2 text-xs rounded-md bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-warning-solid)] border border-[var(--zv-alias-warning-solid)]"
        >
          {conflictNotice}
        </div>
      )}

      <CompanionShortcutControl onErrorNotice={setConflictNotice} />

      {/* Rebindable Actions */}
      <div className="flex flex-col gap-6">
        {Array.from(grouped.entries()).map(([category, actions]) => {
          const categoryKey = `commandPalette.category.${category}` as TranslationKey;
          return (
            <div key={category} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)] border-b border-[var(--zv-alias-border-subtle)] pb-1">
                {t(categoryKey)}
              </h3>
              <div className="flex flex-col divide-y divide-[var(--zv-alias-border-subtle)]">
                {actions.map((action) => {
                  const isRecording = recordingActionId === action.id;
                  const isModified =
                    action.activeCombos.join(',') !== action.defaults.join(',');
                  return (
                    <div
                      key={action.id}
                      data-testid={`shortcut-row-${action.id}`}
                      className="flex items-center justify-between py-2 text-sm gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[var(--zv-alias-text-primary)] font-mono text-xs truncate">
                          {action.label || action.id}
                        </span>
                        {action.contributed && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)]">
                            {t('settings.shortcuts.contributed')}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-testid={`shortcut-rebind-${action.id}`}
                          onClick={() =>
                            setRecordingActionId(isRecording ? null : action.id)
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs border transition-colors ${
                            isRecording
                              ? 'border-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)]'
                              : 'border-transparent hover:border-[var(--zv-alias-border-default)] hover:bg-[var(--zv-alias-surface-hover)]'
                          }`}
                          title={t('settings.shortcuts.clickToRecord')}
                        >
                          {isRecording ? (
                            <span className="font-mono text-[11px]">{t('settings.shortcuts.pressKeys')}</span>
                          ) : action.activeCombos.length > 0 ? (
                            <TipKeybindLabel actionId={action.id} />
                          ) : (
                            <span className="text-[11px] text-[var(--zv-alias-text-muted)]">
                              {t('settings.shortcuts.unbound')}
                            </span>
                          )}
                        </button>

                        {isModified && (
                          <button
                            type="button"
                            data-testid={`shortcut-reset-${action.id}`}
                            onClick={() => resetDesktopAction(action.id)}
                            className="text-[11px] text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]"
                            title={t('settings.shortcuts.resetTooltip')}
                          >
                            {t('action.reset')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Fixed read-only shortcuts (never rebindable) */}
        <div className="flex flex-col gap-2" data-readonly="true">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)] border-b border-[var(--zv-alias-border-subtle)] pb-1">
            {t('settings.shortcuts.subtitle')}
          </h3>
          <div className="flex flex-col divide-y divide-[var(--zv-alias-border-subtle)]">
            {KEYBIND_READONLY.map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                className="flex items-center justify-between py-2 text-sm"
              >
                <span className="text-[var(--zv-alias-text-muted)] font-mono text-xs">
                  {item.id}
                </span>
                <div className="flex items-center gap-1.5">
                  {item.keys.map((combo) => (
                    <KbdGroup key={combo} keys={comboTokens(combo)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
