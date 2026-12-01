import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconAlertTriangle, IconRotateClockwise } from '@tabler/icons-react';
import { SettingsSection, useTranslator, type MessageKey } from '@zavorth/ui';
import {
  KEYBINDING_ACTIONS,
  keybindingsStore,
  updateKeybinding,
  resetAllKeybindings,
  findKeybindingConflicts,
  extractKeybindingFromEvent,
  formatKeybinding,
  type KeybindingAction,
} from '@/core/settings/KeybindingsBus';

const ACTION_LABEL_KEYS: Readonly<Record<KeybindingAction, MessageKey>> = {
  commandPalette: 'settings.shortcuts.action.commandPalette',
  newSession: 'settings.shortcuts.action.newSession',
  toggleRightPanel: 'settings.shortcuts.action.toggleRightPanel',
  openSettings: 'settings.shortcuts.action.openSettings',
};

const ACTION_DESC_KEYS: Readonly<Record<KeybindingAction, MessageKey>> = {
  commandPalette: 'settings.shortcuts.action.commandPaletteDesc',
  newSession: 'settings.shortcuts.action.newSessionDesc',
  toggleRightPanel: 'settings.shortcuts.action.toggleRightPanelDesc',
  openSettings: 'settings.shortcuts.action.openSettingsDesc',
};

export const KeybindingsPanel: React.FC = () => {
  const t = useTranslator();
  const keybindings = useStore(keybindingsStore);
  const [recordingAction, setRecordingAction] = useState<KeybindingAction | null>(null);

  const isMac = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPod|iPhone|iPad/i.test(navigator.platform ?? ''),
    [],
  );

  const conflicts = useMemo(() => findKeybindingConflicts(keybindings), [keybindings]);

  useEffect(() => {
    if (!recordingAction) {
      return;
    }

    const handleCapture = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        setRecordingAction(null);
        return;
      }

      const combo = extractKeybindingFromEvent(event);
      if (combo) {
        updateKeybinding(recordingAction, combo);
        setRecordingAction(null);
      }
    };

    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [recordingAction]);

  return (
    <div className="zv-settings__panel flex flex-col gap-6" data-testid="desktop-keybindings-panel">
      <div className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.shortcuts.title')}</h2>
        <p className="zv-settings__panel-desc">{t('settings.shortcuts.description')}</p>
      </div>

      <SettingsSection
        title={t('settings.shortcuts.tabTitle')}
        description={t('settings.shortcuts.recordHint')}
      >
        <div className="divide-y divide-zv-line-subtle">
          {KEYBINDING_ACTIONS.map((action) => {
            const combo = keybindings[action];
            const isRecording = recordingAction === action;
            const conflictPeer = conflicts[action];
            const label = t(ACTION_LABEL_KEYS[action]);
            const description = t(ACTION_DESC_KEYS[action]);

            return (
              <div
                key={action}
                className="flex items-center justify-between gap-4 py-3.5 first:pt-1"
                data-testid={`keybinding-row-${action}`}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium text-zv-primary">{label}</span>
                    {conflictPeer ? (
                      <span
                        data-testid={`keybinding-conflict-${action}`}
                        className="inline-flex items-center gap-1 rounded-md border border-zv-warning/30 bg-zv-warning-soft px-1.5 py-0.5 text-[10.5px] font-medium text-zv-warning"
                      >
                        <IconAlertTriangle size={11} stroke={1.7} />
                        <span>
                          {t('settings.shortcuts.conflictWith', {
                            action: t(ACTION_LABEL_KEYS[conflictPeer]),
                          })}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11.5px] text-zv-muted leading-relaxed">
                    {description}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setRecordingAction(isRecording ? null : action)}
                  data-testid={`keybinding-record-${action}`}
                  aria-label={`${label}: ${formatKeybinding(combo, isMac)}`}
                  aria-pressed={isRecording}
                  title={t('settings.shortcuts.recordHint')}
                  className={`shrink-0 rounded-lg border px-3 py-1.5 font-mono text-[11.5px] font-medium transition-all cursor-pointer ${
                    isRecording
                      ? 'border-zv-focus bg-zv-accent-soft text-zv-primary ring-1 ring-zv-focus'
                      : conflictPeer
                      ? 'border-zv-warning/40 bg-zv-raised text-zv-warning hover:bg-zv-hover'
                      : 'border-zv-line bg-zv-raised text-zv-primary hover:bg-zv-hover'
                  }`}
                >
                  {isRecording ? t('settings.shortcuts.recording') : formatKeybinding(combo, isMac)}
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end pt-4">
          <button
            type="button"
            onClick={() => {
              setRecordingAction(null);
              resetAllKeybindings();
            }}
            data-testid="keybindings-reset-all"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-transparent px-3 py-1.5 text-[11.5px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <IconRotateClockwise size={13} stroke={1.6} />
            <span>{t('settings.shortcuts.resetAll')}</span>
          </button>
        </div>
      </SettingsSection>
    </div>
  );
};
