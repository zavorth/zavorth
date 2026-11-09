import type * as React from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { Square } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface GenerateButtonProps extends Omit<React.ComponentProps<typeof Button>, 'children' | 'onClick'> {
  generating: boolean
  generatingLabel?: string
  iconSize?: number | string
  label: string
  onCancel?: () => void
  onGenerate: () => void
}

export function GenerateButton({
  className,
  disabled,
  generating,
  generatingLabel,
  iconSize = 12,
  label,
  onCancel,
  onGenerate,
  ...rest
}: GenerateButtonProps) {
  const currentTooltip = generating ? (generatingLabel ?? label) : label
  const isCancellable = generating && Boolean(onCancel)

  return (
    <Tip label={currentTooltip}>
      <Button
        aria-label={currentTooltip}
        className={cn('text-muted-foreground/80 hover:text-foreground transition-colors', className)}
        disabled={generating ? !onCancel : disabled}
        onClick={isCancellable ? onCancel : onGenerate}
        size="icon-xs"
        type="button"
        variant="ghost"
        {...rest}
      >
        {isCancellable ? (
          <Square className="fill-current" size={11} />
        ) : (
          <Codicon name="sparkle" size={iconSize} spinning={generating} />
        )}
      </Button>
    </Tip>
  )
}
