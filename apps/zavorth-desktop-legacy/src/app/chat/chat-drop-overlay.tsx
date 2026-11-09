import { useRef } from 'react'
import type { DragKind } from '@/app/chat/hooks/use-file-drop-zone'
import { DROP_SHEET_BLUR_CLASS, DROP_SHEET_CLASS } from '@/components/ui/drop-affordance'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export interface ChatDropOverlayProps {
  readonly kind: DragKind
}

export function ChatDropOverlay({ kind }: ChatDropOverlayProps) {
  const { t } = useI18n()
  const previousKindRef = useRef<DragKind>(kind)

  if (kind) {
    previousKindRef.current = kind
  }

  const effectiveKind = kind ?? previousKindRef.current

  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 z-40 flex items-center justify-center transition-opacity duration-150 ease-out will-change-opacity',
        kind ? 'opacity-100' : 'opacity-0'
      )}
      data-slot="chat-drop-overlay"
    >
      <div
        className={cn(
          DROP_SHEET_CLASS,
          DROP_SHEET_BLUR_CLASS,
          'absolute inset-2 border-[color-mix(in_srgb,var(--dt-composer-ring)_55%,transparent)] bg-[color-mix(in_srgb,var(--dt-card)_55%,transparent)] rounded-2xl shadow-2xl backdrop-blur-xl'
        )}
      />
      {effectiveKind && (
        <span className="relative text-[11px] font-medium uppercase tracking-wider text-foreground select-none px-4 py-2 rounded-lg bg-black/40 border border-white/10 backdrop-blur-md">
          {effectiveKind === 'session' ? t.composer.dropSession : t.composer.dropFiles}
        </span>
      )}
    </div>
  )
}
