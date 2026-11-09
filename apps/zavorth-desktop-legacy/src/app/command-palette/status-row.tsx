import type * as React from 'react'
import { cn } from '@/lib/utils'

export interface CommandPaletteStatusRowProps {
  icon?: React.ReactNode
  text: string
  tone?: 'error'
}

export function StatusRow({
  icon,
  text,
  tone
}: CommandPaletteStatusRowProps): React.ReactElement {
  return (
    <div
      className={cn(
        'flex items-center justify-center gap-2 px-2 py-6 text-xs transition-colors',
        tone === 'error' ? 'text-(--ui-red)' : 'text-muted-foreground'
      )}
    >
      {icon}
      {text}
    </div>
  )
}
