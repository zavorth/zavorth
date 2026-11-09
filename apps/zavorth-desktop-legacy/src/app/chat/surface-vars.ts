export const COMPOSER_HEIGHT_VAR = '--composer-measured-height'
export const COMPOSER_SURFACE_HEIGHT_VAR = '--composer-surface-measured-height'

export class ChatSurfaceGeometryCoordinator {
  public static locateSurfaceHost(element: Element | null): HTMLElement | null {
    if (!element) {
      return null
    }

    const immediateSurface = element.closest<HTMLElement>('[data-chat-surface]')
    if (immediateSurface) {
      return immediateSurface
    }

    const hostOwnerDescriptor = element.closest<HTMLElement>('[data-composer-owner]')?.dataset.composerOwner
    if (!hostOwnerDescriptor) {
      return null
    }

    const candidateSurfaces = Array.from(document.querySelectorAll<HTMLElement>('[data-chat-surface]'))
    return candidateSurfaces.find(surface => surface.dataset.composerSurfaceId === hostOwnerDescriptor) ?? null
  }

  public static publishSurfaceVariable(element: Element | null, cssVariableName: string, cssValue: string): void {
    const targetSurface = this.locateSurfaceHost(element)
    targetSurface?.style.setProperty(cssVariableName, cssValue)
  }

  public static removeSurfaceVariable(targetSurface: HTMLElement | null, cssVariableName: string): void {
    targetSurface?.style.removeProperty(cssVariableName)
  }
}

export const chatSurfaceRoot = (el: Element | null): HTMLElement | null =>
  ChatSurfaceGeometryCoordinator.locateSurfaceHost(el)

export const setSurfaceVar = (el: Element | null, name: string, value: string): void =>
  ChatSurfaceGeometryCoordinator.publishSurfaceVariable(el, name, value)

export const clearSurfaceVar = (root: HTMLElement | null, name: string): void =>
  ChatSurfaceGeometryCoordinator.removeSurfaceVariable(root, name)
