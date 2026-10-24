import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { AudioLines, ChevronDown, iconSize } from '@/lib/icons'
import { cn } from '@/lib/utils'

import { GHOST_ICON_BTN, PRIMARY_ICON_BTN } from './control-classes'
import { useVoiceEngineName, VoiceEngineRows } from './voice-engine-rows'

export function StartVoiceButton({
  disabled,
  label,
  onStart
}: {
  disabled: boolean
  label: string
  onStart: () => void
}) {
  const { t } = useI18n()
  const activeVoiceEngine = useVoiceEngineName()

  return (
    <span className="flex items-center">
      <Tip label={activeVoiceEngine ? `${label} — ${activeVoiceEngine}` : label} placement="control">
        <Button
          aria-label={label}
          className={cn(PRIMARY_ICON_BTN, activeVoiceEngine && 'rounded-r-none')}
          disabled={disabled}
          onClick={() => {
            triggerHaptic('open')
            onStart()
          }}
          size="icon"
          type="button"
        >
          <AudioLines className={iconSize.sm} />
        </Button>
      </Tip>
      {activeVoiceEngine ? (
        <DropdownMenu>
          <Tip label={t.composer.voiceEngine} placement="control">
            <DropdownMenuTrigger asChild>
              <Button
                aria-label={t.composer.voiceEngine}
                className={cn(GHOST_ICON_BTN, 'w-5 rounded-l-none p-0')}
                disabled={disabled}
                size="icon"
                type="button"
                variant="ghost"
              >
                <ChevronDown className={iconSize.xs} />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end" className="min-w-52">
            <VoiceEngineRows disabled={disabled} />
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </span>
  )
}
