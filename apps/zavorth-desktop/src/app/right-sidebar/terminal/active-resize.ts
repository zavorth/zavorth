interface ActiveTerminalResizeOptions {
  fitOnActivate?: boolean
  onActivate: () => void
  onFit: () => void
}

export function observeActiveTerminalResize(
  hostElement: HTMLElement,
  { fitOnActivate = true, onActivate, onFit }: ActiveTerminalResizeOptions
): () => void {
  let isActivated = false
  let pendingFrameHandle = 0
  let isInitialResizeAcknowledged = false
  let isObserverTerminated = false

  const triggerFitOnNextFrame = () => {
    if (!isActivated || isObserverTerminated || pendingFrameHandle !== 0) {
      return
    }

    pendingFrameHandle = window.requestAnimationFrame(() => {
      pendingFrameHandle = 0
      if (!isObserverTerminated) {
        onFit()
      }
    })
  }

  const resizeObserver = new ResizeObserver(() => {
    if (!isInitialResizeAcknowledged) {
      isInitialResizeAcknowledged = true
      return
    }
    triggerFitOnNextFrame()
  })

  resizeObserver.observe(hostElement)

  pendingFrameHandle = window.requestAnimationFrame(() => {
    pendingFrameHandle = 0
    if (isObserverTerminated) {
      return
    }

    isActivated = true
    if (fitOnActivate) {
      onFit()
    }
    onActivate()
  })

  return () => {
    isObserverTerminated = true
    resizeObserver.disconnect()
    if (pendingFrameHandle !== 0) {
      window.cancelAnimationFrame(pendingFrameHandle)
      pendingFrameHandle = 0
    }
  }
}
