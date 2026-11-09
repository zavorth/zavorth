import * as React from 'react'

export const DialogPortalContainerContext = React.createContext<HTMLElement | null>(null)

export function usePopoverPortalContainer(explicit?: HTMLElement | null): HTMLElement | undefined {
  const dialogContainer = React.useContext(DialogPortalContainerContext)
  return explicit ?? dialogContainer ?? undefined
}
