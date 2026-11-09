import type { ReactElement } from 'react'

export function StatusPendingIcon(): ReactElement {
  return (
    <span
      aria-hidden
      className="box-border size-[0.7rem] rounded-full border border-dashed border-muted-foreground/60"
    />
  )
}
