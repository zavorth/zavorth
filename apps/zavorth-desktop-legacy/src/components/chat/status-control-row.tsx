import type { ReactNode, ReactElement } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'
import { StatusRow } from './status-row'

export interface StatusControlRowProps {
  children: ReactNode
  className?: string
  icon?: string
}

export function StatusControlRow({
  children,
  className,
  icon
}: StatusControlRowProps): ReactElement {
  return (
    <StatusRow
      className={cn('status-control-row text-[0.7rem] text-muted-foreground/80', className)}
      leading={icon ? <Codicon className="text-muted-foreground/70" name={icon} size="0.8rem" /> : undefined}
    >
      {children}
    </StatusRow>
  )
}
