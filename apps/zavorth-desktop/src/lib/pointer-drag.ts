export function startPointerDrag(
  handlePointerMove: (pointerEvent: PointerEvent) => void,
  handlePointerRelease?: (pointerEvent: PointerEvent) => void
): () => void {
  const onMoveListener = (event: PointerEvent): void => {
    handlePointerMove(event)
  }

  const onReleaseListener = (event: PointerEvent): void => {
    detachEventListeners()
    handlePointerRelease?.(event)
  }

  const detachEventListeners = (): void => {
    window.removeEventListener('pointermove', onMoveListener, true)
    window.removeEventListener('pointerup', onReleaseListener, true)
  }

  window.addEventListener('pointermove', onMoveListener, true)
  window.addEventListener('pointerup', onReleaseListener, true)

  return detachEventListeners
}
