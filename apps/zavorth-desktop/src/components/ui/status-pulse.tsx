/**
 * Zavorth Synchronized Status Pulse.
 * Compositor-friendly periodic animation with zero background CPU wake during window idle.
 */

import { type ComponentProps, useEffect, useRef } from 'react'
import * as React from 'react'

import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'

const PULSE_ANIM_DURATION_MS = 400
const PULSE_IDLE_CYCLE_MS = 5_000

type PulseParticipant = { play: () => void; cancel: () => void }

const pulseParticipants = new Set<PulseParticipant>()
let globalPauseController: ReturnType<typeof createRendererLoopPauseController> | null = null
let globalCycleTimer = 0

function clearCycleTimer(): void {
  if (globalCycleTimer !== 0) {
    window.clearTimeout(globalCycleTimer)
    globalCycleTimer = 0
  }
}

function executeCycleBeat(): void {
  globalCycleTimer = 0
  if (globalPauseController?.isPaused() || pulseParticipants.size === 0) {
    return
  }

  for (const participant of pulseParticipants) {
    participant.play()
  }

  globalCycleTimer = window.setTimeout(executeCycleBeat, PULSE_IDLE_CYCLE_MS)
}

function handlePauseStateChange(): void {
  clearCycleTimer()
  if (globalPauseController?.isPaused()) {
    for (const participant of pulseParticipants) {
      participant.cancel()
    }
    return
  }
  executeCycleBeat()
}

function registerPulseParticipant(participant: PulseParticipant): () => void {
  pulseParticipants.add(participant)

  if (!globalPauseController) {
    globalPauseController = createRendererLoopPauseController(handlePauseStateChange)
  }

  if (globalCycleTimer === 0 && !globalPauseController.isPaused()) {
    participant.play()
    globalCycleTimer = window.setTimeout(executeCycleBeat, PULSE_IDLE_CYCLE_MS)
  }

  return () => {
    pulseParticipants.delete(participant)
    if (pulseParticipants.size === 0) {
      clearCycleTimer()
      globalPauseController?.dispose()
      globalPauseController = null
    }
  }
}

export interface StatusPulseProps extends Omit<ComponentProps<'span'>, 'children' | 'ref'> {
  kind: 'opacity' | 'ping'
  opacity?: number
}

export function StatusPulse({ kind, opacity = 1, ...props }: StatusPulseProps): React.JSX.Element {
  const elementRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const domNode = elementRef.current
    if (
      !domNode ||
      typeof domNode.animate !== 'function' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }

    let currentAnim: Animation | null = null

    const playPulse = () => {
      currentAnim?.cancel()
      currentAnim = domNode.animate(
        kind === 'ping'
          ? [
              { opacity, transform: 'scale(1)' },
              { opacity: 0, transform: 'scale(2)' }
            ]
          : [{ opacity: 1 }, { opacity: 0.5 }, { opacity: 1 }],
        {
          duration: PULSE_ANIM_DURATION_MS,
          easing: kind === 'ping' ? 'cubic-bezier(0, 0, 0.2, 1)' : 'ease-in-out',
          iterations: 1
        }
      )
    }

    const cancelPulse = () => {
      currentAnim?.cancel()
      currentAnim = null
    }

    const unregister = registerPulseParticipant({ play: playPulse, cancel: cancelPulse })
    return () => {
      unregister()
      cancelPulse()
    }
  }, [kind, opacity])

  return <span data-slot="status-pulse" {...props} ref={elementRef} />
}
