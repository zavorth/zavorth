/**
 * Zavorth Collapsible Disclosure Caret.
 * Responsive rotation arrow indicating disclosure expand/collapse states.
 */

import * as React from 'react'

import { Codicon, type CodiconProps } from '@/components/ui/codicon'
import { cn } from '@/lib/utils'

export interface DisclosureCaretProps extends Omit<CodiconProps, 'name'> {
  open: boolean
}

export function DisclosureCaret({
  className,
  open,
  size = '0.75rem',
  ...restProps
}: DisclosureCaretProps): React.JSX.Element {
  return (
    <Codicon
      data-slot="disclosure-caret"
      name="chevron-right"
      size={size}
      className={cn('shrink-0 transition-transform duration-150', open && 'rotate-90', className)}
      {...restProps}
    />
  )
}
