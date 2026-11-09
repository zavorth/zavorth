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

type MovementPhase = 'fall' | 'jump' | 'pause' | 'walk'

const computeRandomBetween = (min: number, max: number): number => min + Math.random() * (max - min)
const cubicOut = (t: number): number => 1 - (1 - t) ** 3
const resolveDirectionSign = (delta: number): -1 | 0 | 1 => (delta > 0 ? 1 : delta < 0 ? -1 : 0)

export interface PetRoamOptions {
  commit: (point: Point) => void
  containerRef: RefObject<HTMLDivElement | null>
  enabled: boolean
  isInteracting: () => boolean
  loopMs: number
  overlayOpen: boolean
  petH: number
  petW: number
}

export function usePetRoam({
  commit,
  containerRef,
  enabled,
  isInteracting,
  loopMs,
  overlayOpen,
  petH,
  petW
}: PetRoamOptions): void {
  useEffect(() => {
    if (!enabled) {
      $petMotion.set(null)
      $petRoamDir.set(0)
      return
    }

    const hostElement = containerRef.current
    if (!hostElement) {
      return
    }

    const horizontalSpeedPxPerSec = (petW * STRIDE_PER_LOOP) / (loopMs / 1000)
    const calculateRestY = (ledge: Ledge): number => groundTop(ledge, petH)

    const initialRect = hostElement.getBoundingClientRect()
    const currentPos: Point = { x: initialRect.left, y: initialRect.top }

    let currentPhase: MovementPhase = 'pause'
    let pauseExpirationMs = performance.now() + computeRandomBetween(400, 1200)
    let previousTimestamp = performance.now()
    let animationFrameId = 0
    let pauseTimeoutId = 0
    let isTerminated = false
    let pauseLoopController: ReturnType<typeof createRendererLoopPauseController> | null = null

    let targetWalkX = currentPos.x
    let activeLedge: Ledge | null = null
    let destinationLedge: Ledge | null = null
    let scheduledHopLedge: Ledge | null = null

    let verticalVelocity = 0
    let jumpOriginY = 0
    let jumpElapsedTime = 0

    const syncDomCoordinates = () => {
      hostElement.style.left = `${currentPos.x}px`
      hostElement.style.top = `${currentPos.y}px`
    }

    const updatePetStateSignals = (pose: PetState | null, dir: -1 | 0 | 1) => {
      $petMotion.set(pose)
      $petRoamDir.set(dir)
    }

    const isRendererSuspended = () =>
      pauseLoopController?.isPaused() ?? document.visibilityState === 'hidden'

    const stopAnimationFrame = () => {
      if (animationFrameId !== 0) {
        window.cancelAnimationFrame(animationFrameId)
        animationFrameId = 0
      }
    }

    const stopPauseTimeout = () => {
      if (pauseTimeoutId !== 0) {
        window.clearTimeout(pauseTimeoutId)
        pauseTimeoutId = 0
      }
    }

    const clearActiveTimers = () => {
      stopAnimationFrame()
      stopPauseTimeout()
    }

    const scheduleNextFrame = (currentTime = performance.now()) => {
      if (isTerminated || isRendererSuspended() || animationFrameId !== 0 || pauseTimeoutId !== 0) {
        return
      }

      if (currentPhase === 'pause') {
        const remainingPause = Math.max(0, pauseExpirationMs - currentTime)
        if (remainingPause > 0) {
          pauseTimeoutId = window.setTimeout(() => {
            pauseTimeoutId = 0
            executeLoopStep(performance.now())
          }, Math.min(remainingPause, PAUSE_POLL_MS))
          return
        }
      }

      animationFrameId = window.requestAnimationFrame(executeLoopStep)
    }

    const onPauseStateToggle = () => {
      clearActiveTimers()
      previousTimestamp = performance.now()

      if (isRendererSuspended()) {
        updatePetStateSignals(null, 0)
        return
      }

      scheduleNextFrame(previousTimestamp)
    }

    const enterRestPhase = (currentTime: number) => {
      currentPhase = 'pause'
      pauseExpirationMs = currentTime + dwellMs(PAUSE_DWELL)
      updatePetStateSignals(null, 0)
      commit({ ...currentPos })
    }

    const landOnLedge = (ledge: Ledge, currentTime: number) => {
      currentPos.y = calculateRestY(ledge)
      activeLedge = ledge
      syncDomCoordinates()
      enterRestPhase(currentTime)
    }

    const initiateVerticalMotion = (ledge: Ledge) => {
      destinationLedge = ledge

      if (calculateRestY(ledge) < currentPos.y - 1) {
        currentPhase = 'jump'
        jumpOriginY = currentPos.y
        jumpElapsedTime = 0
      } else {
        currentPhase = 'fall'
        verticalVelocity = 0
      }

      updatePetStateSignals('jump', 0)
    }

    const planNextMovement = (currentTime: number) => {
      const availableLedges = overlayOpen ? [overlayLedge(petW)] : snapshotLedges(petW, petH)
      activeLedge = resolveLedge(availableLedges, currentPos.x, currentPos.y, petH)

      if (Math.abs(currentPos.y - calculateRestY(activeLedge)) > GROUND_EPS) {
        initiateVerticalMotion(activeLedge)
        return
      }

      const connectedLedges = availableLedges.filter(
        ledge => ledge !== activeLedge && overlapsX(activeLedge!, ledge)
      )
      const chosenMove = chooseMove(connectedLedges.length > 0)

      if (chosenMove === 'rest') {
        enterRestPhase(currentTime)
        return
      }

      if (chosenMove === 'hop') {
        const target = connectedLedges[Math.floor(Math.random() * connectedLedges.length)]!
        const minX = Math.max(activeLedge.left, target.left)
        const maxX = Math.min(activeLedge.right, target.right)
        scheduledHopLedge = target
        targetWalkX = minX + Math.random() * (maxX - minX)
      } else {
        scheduledHopLedge = null
        targetWalkX = pickStrollTarget(activeLedge, currentPos.x)
      }

      currentPhase = 'walk'
      updatePetStateSignals('run', resolveDirectionSign(targetWalkX - currentPos.x))
    }

    const executeLoopStep = (currentTime: number) => {
      animationFrameId = 0
      pauseTimeoutId = 0

      if (isTerminated || isRendererSuspended()) {
        updatePetStateSignals(null, 0)
        return
      }

      const deltaSec = Math.min(MAX_DT_S, (currentTime - previousTimestamp) / 1000)
      previousTimestamp = currentTime

      if (isInteracting()) {
        const liveBounds = hostElement.getBoundingClientRect()
        currentPos.x = liveBounds.left
        currentPos.y = liveBounds.top
        currentPhase = 'pause'
        scheduledHopLedge = null
        pauseExpirationMs = currentTime + DROP_SETTLE_MS
        updatePetStateSignals(null, 0)
        scheduleNextFrame(currentTime)
        return
      }

      switch (currentPhase) {
        case 'pause': {
          if (currentTime >= pauseExpirationMs) {
            planNextMovement(currentTime)
          }
          break
        }

        case 'walk': {
          const distanceRemaining = targetWalkX - currentPos.x
          const maxStepDistance = horizontalSpeedPxPerSec * deltaSec

          if (Math.abs(distanceRemaining) <= Math.max(ARRIVE_EPS, maxStepDistance)) {
            currentPos.x = targetWalkX
            syncDomCoordinates()

            if (scheduledHopLedge) {
              const hopTarget = scheduledHopLedge
              scheduledHopLedge = null
              initiateVerticalMotion(hopTarget)
            } else {
              enterRestPhase(currentTime)
            }
          } else {
            currentPos.x += Math.sign(distanceRemaining) * maxStepDistance
            syncDomCoordinates()
          }
          break
        }

        case 'fall': {
          if (!destinationLedge) {
            enterRestPhase(currentTime)
            break
          }

          verticalVelocity += GRAVITY_PX_S2 * deltaSec
          currentPos.y += verticalVelocity * deltaSec

          if (currentPos.y >= calculateRestY(destinationLedge)) {
            landOnLedge(destinationLedge, currentTime)
          } else {
            syncDomCoordinates()
          }
          break
        }

        case 'jump': {
          if (!destinationLedge) {
            enterRestPhase(currentTime)
            break
          }

          jumpElapsedTime += deltaSec * 1000
          const progress = Math.min(1, jumpElapsedTime / JUMP_DUR_MS)
          currentPos.y = jumpOriginY + (calculateRestY(destinationLedge) - jumpOriginY) * cubicOut(progress)

          if (progress >= 1) {
            landOnLedge(destinationLedge, currentTime)
          } else {
            syncDomCoordinates()
          }
          break
        }
      }

      scheduleNextFrame(currentTime)
    }

    pauseLoopController = createRendererLoopPauseController(onPauseStateToggle)
    scheduleNextFrame()

    return () => {
      isTerminated = true
      clearActiveTimers()
      pauseLoopController?.dispose()
      updatePetStateSignals(null, 0)
      commit({ ...currentPos })
    }
  }, [commit, containerRef, enabled, isInteracting, loopMs, overlayOpen, petH, petW])
}
