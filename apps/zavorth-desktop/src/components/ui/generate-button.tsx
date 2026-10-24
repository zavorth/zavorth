/**
 * Zavorth AI Generation Action Button.
 * Sparkle generation trigger with in-flight cancellation and spin states.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Tip } from '@/components/ui/tooltip'
import { Square } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface GenerateButtonProps
  extends Omit<React.ComponentProps<typeof Button>, 'children' | 'onClick'> {
  generating: boolean
  onGenerate: () => void
  onCancel?: () => void
  label: string
  generatingLabel?: string
  iconSize?: number | string
}

export function GenerateButton({
  generating,
  onGenerate,
  onCancel,
  label,
  generatingLabel,
  disabled,
  iconSize = 12,
  className,
  ...restProps
}: GenerateButtonProps): React.JSX.Element {
  const tooltipText = generating ? (generatingLabel ?? label) : label
  const canCancel = generating && Boolean(onCancel)

  return (
    <Tip label={tooltipText}>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={tooltipText}
        disabled={generating ? !onCancel : disabled}
        onClick={canCancel ? onCancel : onGenerate}
        className={cn('text-muted-foreground/80 hover:text-foreground', className)}
        {...restProps}
      >
        {canCancel ? (
          <Square className="fill-current" size={11} />
        ) : (
          <Codicon name="sparkle" size={iconSize} spinning={generating} />
        )}
      </Button>
    </Tip>
  )
}
