import { useEffect, useRef } from 'react'

import { KbdCombo } from '@/components/ui/kbd'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useI18n } from '@/i18n'
import { iconSize, X } from '@/lib/icons'
import { useKeybindHint } from '@/lib/keybinds/use-keybind-hint'
import type { TipSide } from '@/lib/tips/catalog'
import type { ActiveTip } from '@/store/tips'

export interface TipBubbleProps {
  action?: ActiveTip['action']
  anchor: HTMLElement
  keybind?: string
  onClose: () => void
  side: TipSide
  text: string
  title?: string
}

export function TipBubble({ action, anchor, keybind, onClose, side, text, title }: TipBubbleProps) {
  const { t } = useI18n()
  const keybindShortcut = useKeybindHint(keybind ?? '')
  const anchorReference = useRef<HTMLElement | null>(anchor)

  anchorReference.current = anchor

  useEffect(() => {
    anchor.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [anchor])

  return (
    <Popover open>
      <PopoverAnchor virtualRef={anchorReference} />
      <PopoverContent
        align="center"
        aria-live="polite"
        className="tip-bubble w-72 rounded-lg border-primary/20 bg-primary/95 p-3 text-primary-foreground shadow-xl backdrop-blur-md"
        onInteractOutside={e => e.preventDefault()}
        role="status"
        side={side}
        sideOffset={8}
      >
        <div className="flex items-start justify-between gap-2">
          {title && <h4 className="text-xs font-semibold tracking-tight">{title}</h4>}
          <button
            aria-label={t.tips.close}
            className="ml-auto inline-flex size-5 items-center justify-center rounded text-primary-foreground/70 hover:bg-primary-foreground/10 hover:text-primary-foreground"
            onClick={onClose}
            type="button"
          >
            <X className={iconSize.xs} />
          </button>
        </div>

        <p className="mt-1 text-xs text-primary-foreground/90">{text}</p>

        {(keybindShortcut || action) && (
          <div className="mt-2.5 flex items-center justify-between gap-2 pt-1 border-t border-primary-foreground/10 text-[11px]">
            {keybindShortcut ? <KbdCombo combo={keybindShortcut} /> : <span />}
            {action && (
              <button
                className="font-medium underline underline-offset-2 hover:text-primary-foreground"
                onClick={action.onSelect}
                type="button"
              >
                {action.label}
              </button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
