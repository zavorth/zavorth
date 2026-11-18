import React, { useMemo } from 'react';
import {
  ACTION_CATEGORIES,
  KEYBIND_READONLY,
  comboTokens,
  defaultActionRegistry,
  type ActionCategory,
  type RegisteredAction,
} from '@zavorth/core';
import { KbdGroup, TipKeybindLabel, useTranslator } from '@zavorth/ui';
import type { TranslationKey } from '@zavorth/ui/i18n';

export const ShortcutsSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const allActions = useMemo(() => defaultActionRegistry.list(), []);

  const grouped = useMemo(() => {
    const map = new Map<ActionCategory, RegisteredAction[]>();
    for (const cat of ACTION_CATEGORIES) {
      const items = allActions.filter((a) => a.category === cat);
      if (items.length > 0) {
        map.set(cat, items);
      }
    }
    return map;
  }, [allActions]);

  return (
    <div className="flex flex-col gap-6 p-6 overflow-y-auto max-h-[640px]">
      <div>
        <h2 className="text-lg font-semibold text-[var(--zv-alias-text-primary)]">
          {t('settings.shortcuts.title') || 'Keyboard Shortcuts'}
        </h2>
        <p className="text-sm text-[var(--zv-alias-text-secondary)] mt-1">
          {t('settings.shortcuts.subtitle') || 'Global and workspace hotkeys.'}
        </p>
      </div>

      <div className="flex flex-col gap-6">
        {Array.from(grouped.entries()).map(([category, actions]) => {
          const categoryKey = `commandPalette.category.${category}` as TranslationKey;
          return (
            <div key={category} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)] border-b border-[var(--zv-alias-border-subtle)] pb-1">
                {t(categoryKey)}
              </h3>
              <div className="flex flex-col divide-y divide-[var(--zv-alias-border-subtle)]">
                {actions.map((action) => (
                  <div
                    key={action.id}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <span className="text-[var(--zv-alias-text-primary)] font-mono text-xs">
                      {action.id}
                    </span>
                    <TipKeybindLabel actionId={action.id} />
                  </div>
                ))}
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
                className="flex items-center justify-between py-2.5 text-sm"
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
