/**
 * Zavorth Semantic Row Click Target.
 * Real <button> element enforcing type="button" and stable slot identification.
 */

import * as React from 'react'

export function RowButton({ className, type = 'button', ...props }: React.ComponentProps<'button'>): React.JSX.Element {
  return <button data-slot="row-button" type={type} className={className} {...props} />
}
