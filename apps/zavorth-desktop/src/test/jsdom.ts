import { vi } from 'vitest'

class MockResizeObserver {
  disconnect(): void {}
  observe(): void {}
  unobserve(): void {}
}

export function stubResizeObserver(): void {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
}

export function stubMenuDomApis(): void {
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
  Element.prototype.scrollIntoView ??= () => undefined
}
