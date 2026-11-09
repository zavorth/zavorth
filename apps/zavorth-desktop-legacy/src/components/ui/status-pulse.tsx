import { type ComponentProps, useEffect, useRef } from 'react'

import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'

const PULSE_DURATION_MS = 400
const PULSE_PERIOD_MS = 5_000

interface PulseSubscriber {
  cancel: () => void
  play: () => void
}

const pulseSubscribers = new Set<PulseSubscriber>()
let sharedPauseController: ReturnType<typeof createRendererLoopPauseController> | null = null
let sharedTimerId = 0

const clearPulseTimer = () => {
  if (sharedTimerId !== 0) {
    window.clearTimeout(sharedTimerId)
    sharedTimerId = 0
  }
}

const triggerAlignedPulseBeat = () => {
  sharedTimerId = 0

  if (sharedPauseController?.isPaused() || pulseSubscribers.size === 0) {
    return
  }

  for (const subscriber of pulseSubscribers) {
    subscriber.play()
  }

  sharedTimerId = window.setTimeout(triggerAlignedPulseBeat, PULSE_PERIOD_MS)
}

const onPauseStateChange = () => {
  clearPulseTimer()

  if (sharedPauseController?.isPaused()) {
    for (const subscriber of pulseSubscribers) {
      subscriber.cancel()
    }
    return
  }

  triggerAlignedPulseBeat()
}

const registerPulseSubscriber = (subscriber: PulseSubscriber): (() => void) => {
  pulseSubscribers.add(subscriber)

  if (!sharedPauseController) {
    sharedPauseController = createRendererLoopPauseController(onPauseStateChange)
  }

  if (sharedTimerId === 0 && !sharedPauseController.isPaused()) {
    subscriber.play()
    sharedTimerId = window.setTimeout(triggerAlignedPulseBeat, PULSE_PERIOD_MS)
  }

  return () => {
    pulseSubscribers.delete(subscriber)

    if (pulseSubscribers.size === 0) {
      clearPulseTimer()
      sharedPauseController?.dispose()
      sharedPauseController = null
    }
  }
}

export interface StatusPulseProps extends Omit<ComponentProps<'span'>, 'children' | 'ref'> {
  kind: 'opacity' | 'ping'
  opacity?: number
}

export function StatusPulse({ kind, opacity = 1, ...props }: StatusPulseProps) {
  const spanRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = spanRef.current
    if (
      !element ||
      typeof element.animate !== 'function' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }

    let activeAnimation: Animation | null = null

    const play = () => {
      activeAnimation?.cancel()
      activeAnimation = element.animate(
        kind === 'ping'
          ? [
              { opacity, transform: 'scale(1)' },
              { opacity: 0, transform: 'scale(2)' }
            ]
          : [{ opacity: 1 }, { opacity: 0.5 }, { opacity: 1 }],
        {
          duration: PULSE_DURATION_MS,
          easing: kind === 'ping' ? 'cubic-bezier(0, 0, 0.2, 1)' : 'ease-in-out',
          iterations: 1
        }
      )
    }

    const cancel = () => {
      activeAnimation?.cancel()
      activeAnimation = null
    }

    const unsubscribe = registerPulseSubscriber({ cancel, play })

    return () => {
      unsubscribe()
      cancel()
    }
  }, [kind, opacity])

  return <span {...props} ref={spanRef} />
}
