import type React from 'react'

import { cn } from '@/lib/utils'

export interface StatusRowProps {
  readonly icon?: React.ReactNode
  readonly text: string
  readonly tone?: 'error'
}

export function StatusRow({ icon, text, tone }: StatusRowProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-center gap-2 px-2 py-6 text-xs',
        tone === 'error' ? 'text-(--ui-red)' : 'text-muted-foreground'
      )}
    >
      {icon}
      <span>{text}</span>
    </div>
  )
}
