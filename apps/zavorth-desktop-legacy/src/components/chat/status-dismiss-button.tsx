import type { ReactElement } from 'react'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'

export interface StatusDismissButtonProps {
  label: string
  onDismiss: () => void
}

export function StatusDismissButton({
  label,
  onDismiss
}: StatusDismissButtonProps): ReactElement {
  return (
    <Button
      aria-label={label}
      className="status-dismiss-button text-muted-foreground/60 hover:text-foreground/90 transition-colors"
      data-slot="status-dismiss"
      onClick={event => {
        event.stopPropagation()
        onDismiss()
      }}
      onKeyDown={event => event.stopPropagation()}
      size="icon-xs"
      type="button"
      variant="ghost"
    >
      <Codicon name="close" size="0.8rem" />
    </Button>
  )
}
