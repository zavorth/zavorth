import { type RefObject, useEffect } from 'react'

import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'
import { $petMotion, $petRoamDir, type PetState } from '@/store/pet'

import { chooseMove, dwellMs, PAUSE_DWELL, pickStrollTarget } from './roam-behavior'
import {
  GROUND_EPS,
  groundTop,
  type Ledge,
  overlapsX,
  overlayLedge,
  resolveLedge,
  snapshotLedges
} from './roam-geometry'

interface Point {
  x: number
  y: number
}

const STRIDE_PER_LOOP = 0.8
const GRAVITY_PX_S2 = 5200
const JUMP_DUR_MS = 460
const DROP_SETTLE_MS = 90
const ARRIVE_EPS = 1.5
const MAX_DT_S = 0.05
const PAUSE_POLL_MS = 250

type Phase = 'pause' | 'walk' | 'fall' | 'jump'

const sampleRandomRange = (min: number, max: number): number => min + Math.random() * (max - min)
const easeOutCubic = (progress: number): number => 1 - (1 - progress) ** 3
const computeSignDirection = (num: number): -1 | 0 | 1 => (num > 0 ? 1 : num < 0 ? -1 : 0)

interface PetRoamOptions {
  enabled: boolean
  containerRef: RefObject<HTMLDivElement | null>
  isInteracting: () => boolean
  petW: number
  petH: number
  loopMs: number
  overlayOpen: boolean
  commit: (point: Point) => void
}

export function usePetRoam({
  enabled,
  containerRef,
  isInteracting,
  petW,
  petH,
  loopMs,
  overlayOpen,
  commit
}: PetRoamOptions): void {
  useEffect(() => {
    if (!enabled) {
      $petMotion.set(null)
      $petRoamDir.set(0)
      return
    }

    const element = containerRef.current
    if (!element) {
      return
    }

    const walkSpeedPxPerSecond = (petW * STRIDE_PER_LOOP) / (loopMs / 1000)
    const computeRestY = (targetLedge: Ledge): number => groundTop(targetLedge, petH)

    const initialRect = element.getBoundingClientRect()
    const currentPosition: Point = { x: initialRect.left, y: initialRect.top }

    let currentPhase: Phase = 'pause'
    let pauseUntilTimestamp = performance.now() + sampleRandomRange(400, 1200)
    let lastRecordedTimestamp = performance.now()
    let activeAnimationFrame = 0
    let pauseTimerHandle = 0
    let isTerminated = false
    let pauseLoopController: ReturnType<typeof createRendererLoopPauseController> | null = null

    let destinationTargetX = currentPosition.x
    let activeStandingLedge: Ledge | null = null
    let activeDestinationLedge: Ledge | null = null
    let pendingLedgeHop: Ledge | null = null

    let fallingVelocity = 0
    let jumpingOriginY = 0
    let jumpingElapsedTimeMs = 0

    const syncElementDomCoordinates = () => {
      element.style.left = `${currentPosition.x}px`
      element.style.top = `${currentPosition.y}px`
    }

    const broadcastPetMotionSignals = (pose: PetState | null, direction: -1 | 0 | 1) => {
      $petMotion.set(pose)
      $petRoamDir.set(direction)
    }

    const isRendererPaused = () => pauseLoopController?.isPaused() ?? document.visibilityState === 'hidden'

    const clearScheduledTasks = () => {
      if (activeAnimationFrame !== 0) {
        window.cancelAnimationFrame(activeAnimationFrame)
        activeAnimationFrame = 0
      }
      if (pauseTimerHandle !== 0) {
        window.clearTimeout(pauseTimerHandle)
        pauseTimerHandle = 0
      }
    }

    const scheduleNextFrame = (currentTime = performance.now()) => {
      if (isTerminated || isRendererPaused() || activeAnimationFrame !== 0 || pauseTimerHandle !== 0) {
        return
      }

      if (currentPhase === 'pause') {
        const remainingDelay = Math.max(0, pauseUntilTimestamp - currentTime)

        if (remainingDelay > 0) {
          pauseTimerHandle = window.setTimeout(
            () => {
              pauseTimerHandle = 0
              executeStep(performance.now())
            },
            Math.min(remainingDelay, PAUSE_POLL_MS)
          )
          return
        }
      }

      activeAnimationFrame = window.requestAnimationFrame(executeStep)
    }

    const handleVisibilityChange = () => {
      clearScheduledTasks()
      lastRecordedTimestamp = performance.now()

      if (isRendererPaused()) {
        broadcastPetMotionSignals(null, 0)
        return
      }

      scheduleNextFrame(lastRecordedTimestamp)
    }

    const enterPauseState = (nowTime: number) => {
      currentPhase = 'pause'
      pauseUntilTimestamp = nowTime + dwellMs(PAUSE_DWELL)
      broadcastPetMotionSignals(null, 0)
      commit({ ...currentPosition })
    }

    const landOnLedge = (surfaceLedge: Ledge, nowTime: number) => {
      currentPosition.y = computeRestY(surfaceLedge)
      activeStandingLedge = surfaceLedge
      syncElementDomCoordinates()
      enterPauseState(nowTime)
    }

    const beginVerticalTransition = (targetSurface: Ledge) => {
      activeDestinationLedge = targetSurface

      if (computeRestY(targetSurface) < currentPosition.y - 1) {
        currentPhase = 'jump'
        jumpingOriginY = currentPosition.y
        jumpingElapsedTimeMs = 0
      } else {
        currentPhase = 'fall'
        fallingVelocity = 0
      }

      broadcastPetMotionSignals('jump', 0)
    }

    const planNextAction = (nowTime: number) => {
      const surfaceLedges = overlayOpen ? [overlayLedge(petW)] : snapshotLedges(petW, petH)
      activeStandingLedge = resolveLedge(surfaceLedges, currentPosition.x, currentPosition.y, petH)

      if (Math.abs(currentPosition.y - computeRestY(activeStandingLedge)) > GROUND_EPS) {
        beginVerticalTransition(activeStandingLedge)
        return
      }

      const reachableLedges = surfaceLedges.filter(
        ledge => ledge !== activeStandingLedge && overlapsX(activeStandingLedge!, ledge)
      )
      const decidedAction = chooseMove(reachableLedges.length > 0)

      if (decidedAction === 'rest') {
        enterPauseState(nowTime)
        return
      }

      if (decidedAction === 'hop') {
        const nextTarget = reachableLedges[Math.floor(Math.random() * reachableLedges.length)]!
        const minOverlapX = Math.max(activeStandingLedge.left, nextTarget.left)
        const maxOverlapX = Math.min(activeStandingLedge.right, nextTarget.right)
        pendingLedgeHop = nextTarget
        destinationTargetX = minOverlapX + Math.random() * (maxOverlapX - minOverlapX)
      } else {
        pendingLedgeHop = null
        destinationTargetX = pickStrollTarget(activeStandingLedge, currentPosition.x)
      }

      currentPhase = 'walk'
      broadcastPetMotionSignals('run', computeSignDirection(destinationTargetX - currentPosition.x))
    }

    const executeStep = (currentTimestamp: number) => {
      activeAnimationFrame = 0
      pauseTimerHandle = 0

      if (isTerminated || isRendererPaused()) {
        broadcastPetMotionSignals(null, 0)
        return
      }

      const deltaSeconds = Math.min(MAX_DT_S, (currentTimestamp - lastRecordedTimestamp) / 1000)
      lastRecordedTimestamp = currentTimestamp

      if (isInteracting()) {
        const currentLiveRect = element.getBoundingClientRect()
        currentPosition.x = currentLiveRect.left
        currentPosition.y = currentLiveRect.top
        currentPhase = 'pause'
        pendingLedgeHop = null
        pauseUntilTimestamp = currentTimestamp + DROP_SETTLE_MS
        broadcastPetMotionSignals(null, 0)
        scheduleNextFrame(currentTimestamp)
        return
      }

      switch (currentPhase) {
        case 'pause': {
          if (currentTimestamp >= pauseUntilTimestamp) {
            planNextAction(currentTimestamp)
          }
          break
        }

        case 'walk': {
          const deltaDistance = destinationTargetX - currentPosition.x
          const maxStepDistance = walkSpeedPxPerSecond * deltaSeconds

          if (Math.abs(deltaDistance) <= Math.max(ARRIVE_EPS, maxStepDistance)) {
            currentPosition.x = destinationTargetX
            syncElementDomCoordinates()

            if (pendingLedgeHop) {
              const target = pendingLedgeHop
              pendingLedgeHop = null
              beginVerticalTransition(target)
            } else {
              enterPauseState(currentTimestamp)
            }
          } else {
            currentPosition.x += Math.sign(deltaDistance) * maxStepDistance
            syncElementDomCoordinates()
          }
          break
        }

        case 'fall': {
          if (!activeDestinationLedge) {
            enterPauseState(currentTimestamp)
            break
          }

          fallingVelocity += GRAVITY_PX_S2 * deltaSeconds
          currentPosition.y += fallingVelocity * deltaSeconds

          if (currentPosition.y >= computeRestY(activeDestinationLedge)) {
            landOnLedge(activeDestinationLedge, currentTimestamp)
          } else {
            syncElementDomCoordinates()
          }
          break
        }

        case 'jump': {
          if (!activeDestinationLedge) {
            enterPauseState(currentTimestamp)
            break
          }

          jumpingElapsedTimeMs += deltaSeconds * 1000
          const progressFactor = Math.min(1, jumpingElapsedTimeMs / JUMP_DUR_MS)
          currentPosition.y =
            jumpingOriginY + (computeRestY(activeDestinationLedge) - jumpingOriginY) * easeOutCubic(progressFactor)

          if (progressFactor >= 1) {
            landOnLedge(activeDestinationLedge, currentTimestamp)
          } else {
            syncElementDomCoordinates()
          }
          break
        }
      }

      scheduleNextFrame(currentTimestamp)
    }

    pauseLoopController = createRendererLoopPauseController(handleVisibilityChange)
    scheduleNextFrame()

    return () => {
      isTerminated = true
      clearScheduledTasks()
      pauseLoopController?.dispose()
      broadcastPetMotionSignals(null, 0)
      commit({ ...currentPosition })
    }
  }, [enabled, petW, petH, loopMs, overlayOpen, containerRef, isInteracting, commit])
}
