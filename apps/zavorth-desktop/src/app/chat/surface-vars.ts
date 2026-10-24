export const COMPOSER_HEIGHT_VAR = '--composer-measured-height'
export const COMPOSER_SURFACE_HEIGHT_VAR = '--composer-surface-measured-height'

export function chatSurfaceRoot(element: Element | null): HTMLElement | null {
  const localContainer = element?.closest<HTMLElement>('[data-chat-surface]')
  if (localContainer) {
    return localContainer
  }

  const ownerIdentifier = element?.closest<HTMLElement>('[data-composer-owner]')?.dataset.composerOwner
  if (!ownerIdentifier) {
    return null
  }

  const registeredSurfaces = [...document.querySelectorAll<HTMLElement>('[data-chat-surface]')]
  return registeredSurfaces.find(surface => surface.dataset.composerSurfaceId === ownerIdentifier) ?? null
}

export function setSurfaceVar(element: Element | null, variableName: string, value: string): void {
  chatSurfaceRoot(element)?.style.setProperty(variableName, value)
}

export function clearSurfaceVar(rootElement: HTMLElement | null, variableName: string): void {
  rootElement?.style.removeProperty(variableName)
}
