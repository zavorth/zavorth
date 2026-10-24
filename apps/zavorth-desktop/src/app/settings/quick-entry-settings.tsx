import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { isSubmitEnter } from '@/lib/ime'
import {
  $quickEntry,
  canUseQuickEntry,
  loadQuickEntrySettings,
  QUICK_ENTRY_DEFAULT_SHORTCUT,
  saveQuickEntrySettings
} from '@/store/quick-entry'

import { ListRow, ToggleRow } from './primitives'

export function QuickEntrySettings() {
  const { t } = useI18n()
  const strings = t.settings.quickEntry
  const entryState = useStore($quickEntry)
  const [inputBuffer, setInputBuffer] = useState<string | null>(null)

  useEffect(() => {
    void loadQuickEntrySettings()
  }, [])

  if (!canUseQuickEntry()) {
    return null
  }

  const handleCommitShortcut = () => {
    const trimmed = (inputBuffer ?? '').trim()
    setInputBuffer(null)

    if (trimmed && trimmed !== entryState.shortcut) {
      void saveQuickEntrySettings({ shortcut: trimmed })
    }
  }

  const resolveStatusText = (): string | null => {
    if (entryState.registered === null) {
      return null
    }
    if (entryState.error === 'taken') {
      return strings.takenBy
    }
    if (entryState.error === 'invalid') {
      return strings.invalidShortcut
    }
    if (entryState.enabled && entryState.registered) {
      return strings.active
    }
    return null
  }

  const statusFeedback = resolveStatusText()

  return (
    <>
      <ToggleRow
        checked={entryState.enabled}
        description={strings.enabledDesc}
        label={strings.enabledTitle}
        onChange={enabled => void saveQuickEntrySettings({ enabled })}
      />
      <ListRow
        action={
          <Input
            aria-label={strings.shortcutTitle}
            disabled={!entryState.enabled}
            onBlur={handleCommitShortcut}
            onChange={event => setInputBuffer(event.target.value)}
            onKeyDown={event => {
              if (isSubmitEnter(event)) {
                event.preventDefault()
                handleCommitShortcut()
              }
            }}
            placeholder={QUICK_ENTRY_DEFAULT_SHORTCUT}
            value={inputBuffer ?? entryState.shortcut}
          />
        }
        below={
          statusFeedback ? (
            <div
              className={
                entryState.error
                  ? 'mt-1 text-[length:var(--conversation-caption-font-size)] text-amber-500/90'
                  : 'mt-1 text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)'
              }
            >
              {statusFeedback}
            </div>
          ) : null
        }
        description={strings.shortcutDesc}
        title={strings.shortcutTitle}
      />
    </>
  )
}
