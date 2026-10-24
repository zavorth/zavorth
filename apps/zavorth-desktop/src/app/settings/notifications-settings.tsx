import { useStore } from '@nanostores/react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useI18n } from '@/i18n'
import { COMPLETION_SOUND_VARIANTS, previewCompletionSound } from '@/lib/completion-sound'
import { triggerHaptic } from '@/lib/haptics'
import { Bell, Play } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { $completionSoundVariantId, setCompletionSoundVariantId } from '@/store/completion-sound'
import {
  $nativeNotifyPrefs,
  NATIVE_NOTIFICATION_KINDS,
  sendTestNativeNotification,
  setNativeNotifyEnabled,
  setNativeNotifyKind
} from '@/store/native-notifications'
import { notify } from '@/store/notifications'

import { CONTROL_TEXT } from './constants'
import { ListRow, SectionHeading, SettingsContent, ToggleRow } from './primitives'

const NOTIFICATION_CAPTION_STYLE = 'text-[length:var(--conversation-caption-font-size)] text-(--ui-text-tertiary)'

function NotificationCaption({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <p className={cn(NOTIFICATION_CAPTION_STYLE, className)}>{children}</p>
}

export function NotificationsSettings() {
  const { t } = useI18n()
  const notifyPreferences = useStore($nativeNotifyPrefs)
  const soundVariantId = useStore($completionSoundVariantId)
  const textStrings = t.settings.notifications

  const handleExecuteNotificationTest = async (): Promise<void> => {
    triggerHaptic('open')
    const success = await sendTestNativeNotification(textStrings.testTitle, textStrings.testBody)
    notify({
      kind: success ? 'info' : 'error',
      message: success ? textStrings.testSent : textStrings.testUnsupported
    })
  }

  return (
    <SettingsContent>
      <SectionHeading icon={Bell} title={textStrings.title} />
      <NotificationCaption className="mb-2 leading-(--conversation-caption-line-height)">
        {textStrings.intro}
      </NotificationCaption>

      <ToggleRow
        checked={notifyPreferences.enabled}
        description={textStrings.enableAllDesc}
        label={textStrings.enableAll}
        onChange={setNativeNotifyEnabled}
      />

      {NATIVE_NOTIFICATION_KINDS.map(kind => (
        <ToggleRow
          checked={notifyPreferences.enabled && notifyPreferences.kinds[kind]}
          description={textStrings.kinds[kind].description}
          disabled={!notifyPreferences.enabled}
          key={kind}
          label={textStrings.kinds[kind].label}
          onChange={isEnabled => setNativeNotifyKind(kind, isEnabled)}
        />
      ))}

      <ListRow
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Select
              onValueChange={selectedVal => {
                const parsedId = Number.parseInt(selectedVal, 10)
                setCompletionSoundVariantId(parsedId)
                previewCompletionSound(parsedId)
                triggerHaptic('selection')
              }}
              value={String(soundVariantId)}
            >
              <SelectTrigger className={cn('min-w-56', CONTROL_TEXT)}>
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                {COMPLETION_SOUND_VARIANTS.map(variant => (
                  <SelectItem key={variant.id} value={String(variant.id)}>
                    {variant.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              className="gap-1.5"
              onClick={() => {
                previewCompletionSound()
                triggerHaptic('crisp')
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <Play className="size-3.5" />
              {textStrings.completionSoundPreview}
            </Button>
          </div>
        }
        description={textStrings.completionSoundDesc}
        title={textStrings.completionSoundTitle}
      />

      <div className="mt-4 flex flex-col gap-2">
        <Button
          className="self-start"
          onClick={() => void handleExecuteNotificationTest()}
          size="sm"
          type="button"
          variant="outline"
        >
          <Bell />
          {textStrings.test}
        </Button>
        <NotificationCaption>{textStrings.focusedHint}</NotificationCaption>
      </div>
    </SettingsContent>
  )
}
