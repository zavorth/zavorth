export interface ActiveTerminalResizeOptions {
  fitOnActivate?: boolean
  onActivate: () => void
  onFit: () => void
}

export function observeActiveTerminalResize(
  host: HTMLElement,
  options: ActiveTerminalResizeOptions
): () => void {
  const { fitOnActivate = true, onActivate, onFit } = options

  let isTargetActivated = false
  let pendingAnimationFrame = 0
  let isInitialResizeProcessed = false
  let isObserverTerminated = false

  const scheduleCoalescedFit = () => {
    if (!isTargetActivated || isObserverTerminated || pendingAnimationFrame !== 0) {
      return
    }

    pendingAnimationFrame = window.requestAnimationFrame(() => {
      pendingAnimationFrame = 0
      if (!isObserverTerminated) {
        onFit()
      }
    })
  }

  const resizeObserverInstance = new ResizeObserver(() => {
    if (!isInitialResizeProcessed) {
      isInitialResizeProcessed = true
      return
    }
    scheduleCoalescedFit()
  })

  resizeObserverInstance.observe(host)

  pendingAnimationFrame = window.requestAnimationFrame(() => {
    pendingAnimationFrame = 0
    if (isObserverTerminated) {
      return
    }

    isTargetActivated = true

    if (fitOnActivate) {
      onFit()
    }

    onActivate()
  })

  return () => {
    isObserverTerminated = true
    resizeObserverInstance.disconnect()

    if (pendingAnimationFrame !== 0) {
      window.cancelAnimationFrame(pendingAnimationFrame)
      pendingAnimationFrame = 0
    }
  }
}
