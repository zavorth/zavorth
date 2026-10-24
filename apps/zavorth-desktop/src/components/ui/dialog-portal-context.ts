/**
 * Zavorth Dialog Portal Container Context.
 * Ensures portalled dropdowns, menus, and popovers maintain proper z-index and DOM hierarchy inside modals.
 */

import * as React from 'react'

export const DialogPortalContainerContext = React.createContext<HTMLElement | null>(null)

export function usePopoverPortalContainer(explicitOverride?: HTMLElement | null): HTMLElement | undefined {
  const enclosingDialogContainer = React.useContext(DialogPortalContainerContext)
  return explicitOverride ?? enclosingDialogContainer ?? undefined
}
