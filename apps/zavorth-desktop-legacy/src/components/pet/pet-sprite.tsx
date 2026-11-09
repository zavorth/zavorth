import { memo, useEffect, useMemo, useRef, useState } from 'react'

import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'
import { $petState, type PetInfo, type PetState } from '@/store/pet'

const FALLBACK_FRAME_WIDTH = 192
const FALLBACK_FRAME_HEIGHT = 208
const FALLBACK_FRAMES_PER_STATE = 6
const FALLBACK_LOOP_DURATION_MS = 1100
const FALLBACK_SPRITE_SCALE = 0.33

function resolveDevicePixelRatio(): number {
  const ratio = window.devicePixelRatio
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1
}

function useRendererDevicePixelRatio(): number {
  const [pixelRatio, setPixelRatio] = useState(resolveDevicePixelRatio)

  useEffect(() => {
    let mediaMatcher: MediaQueryList | null = null

    const handlePixelRatioChange = () => {
      mediaMatcher?.removeEventListener('change', handlePixelRatioChange)
      const currentRatio = resolveDevicePixelRatio()
      setPixelRatio(prev => (prev === currentRatio ? prev : currentRatio))

      mediaMatcher = typeof window.matchMedia === 'function' ? window.matchMedia(`(resolution: ${currentRatio}dppx)`) : null
      mediaMatcher?.addEventListener('change', handlePixelRatioChange)
    }

    window.addEventListener('resize', handlePixelRatioChange)
    window.visualViewport?.addEventListener('resize', handlePixelRatioChange)
    handlePixelRatioChange()

    return () => {
      mediaMatcher?.removeEventListener('change', handlePixelRatioChange)
      window.removeEventListener('resize', handlePixelRatioChange)
      window.visualViewport?.removeEventListener('resize', handlePixelRatioChange)
    }
  }, [])

  return pixelRatio
}

export const DEFAULT_STATE_ROWS = [
  'idle',
  'running-right',
  'running-left',
  'waving',
  'jumping',
  'failed',
  'waiting',
  'running',
  'review'
]

const PET_STATE_CANONICAL_ALIASES: Record<PetState, string[]> = {
  idle: ['idle'],
  wave: ['wave', 'waving'],
  jump: ['jump', 'jumping'],
  run: ['run', 'running'],
  failed: ['failed'],
  review: ['review'],
  waiting: ['waiting']
}

const SPRITE_ROW_TO_STATE_MAP: Record<string, PetState> = {
  idle: 'idle',
  wave: 'wave',
  waving: 'wave',
  jump: 'jump',
  jumping: 'jump',
  run: 'run',
  running: 'run',
  'running-right': 'run',
  'running-left': 'run',
  failed: 'failed',
  review: 'review',
  waiting: 'waiting'
}

export function roamWalkRow(direction: -1 | 0 | 1, stateRows?: string[]): { row?: string; mirror: boolean } {
  if (direction === 0) {
    return { mirror: false }
  }

  const rows = stateRows ?? DEFAULT_STATE_ROWS
  const hasDedicatedLeft = rows.includes('running-left')
  const hasDedicatedRight = rows.includes('running-right')

  if (direction > 0) {
    if (hasDedicatedRight) {
      return { mirror: false, row: 'running-right' }
    }
    if (hasDedicatedLeft) {
      return { mirror: true, row: 'running-left' }
    }
    return { mirror: true }
  }

  if (hasDedicatedLeft) {
    return { mirror: false, row: 'running-left' }
  }

  if (hasDedicatedRight) {
    return { mirror: true, row: 'running-right' }
  }

  return { mirror: false }
}

export interface PetSpriteProps {
  info: PetInfo
  pauseWhenUnfocused?: boolean
  zoom?: number
  stateOverride?: PetState
  rowOverride?: string
}

function PetSpriteComponent({ info, zoom = 1, stateOverride, rowOverride, pauseWhenUnfocused = false }: PetSpriteProps) {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null)
  const currentPetStateRef = useRef<PetState>($petState.get())
  const stateOverrideRef = useRef<PetState | undefined>(stateOverride)
  const rowOverrideRef = useRef<string | undefined>(rowOverride)
  const triggerAnimationStepRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    stateOverrideRef.current = stateOverride
    triggerAnimationStepRef.current()
  }, [stateOverride])

  useEffect(() => {
    rowOverrideRef.current = rowOverride
    triggerAnimationStepRef.current()
  }, [rowOverride])

  const frameWidth = info.frameW ?? FALLBACK_FRAME_WIDTH
  const frameHeight = info.frameH ?? FALLBACK_FRAME_HEIGHT
  const defaultFrames = info.framesPerState ?? FALLBACK_FRAMES_PER_STATE
  const stateFrameMap = info.framesByState
  const rowFrameMap = info.framesByRow
  const cycleDurationMs = info.loopMs ?? FALLBACK_LOOP_DURATION_MS
  const effectiveScale = (info.scale ?? FALLBACK_SPRITE_SCALE) * zoom
  const availableRows = info.stateRows ?? DEFAULT_STATE_ROWS
  const dpr = useRendererDevicePixelRatio()

  const renderedWidth = Math.round(frameWidth * effectiveScale)
  const renderedHeight = Math.round(frameHeight * effectiveScale)
  const canvasBackingWidth = Math.max(1, Math.round(renderedWidth * dpr))
  const canvasBackingHeight = Math.max(1, Math.round(renderedHeight * dpr))

  const spritesheetImage = useMemo(() => {
    if (!info.spritesheetBase64) {
      return null
    }

    const img = new Image()
    img.src = `data:${info.mime ?? 'image/webp'};base64,${info.spritesheetBase64}`
    return img
  }, [info.spritesheetBase64, info.mime])

  useEffect(() => {
    const canvas = canvasElementRef.current
    if (!canvas || !spritesheetImage) {
      return
    }

    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) {
      return
    }

    currentPetStateRef.current = $petState.get()

    let animationFrameHandle = 0
    let scheduledWakeTimerId = 0
    let isTerminated = false
    let currentFrameIndex = 0
    let lastFrameTimestamp = performance.now()
    let lastPaintedFrame = -1
    let lastPaintedRow = -1
    let activeRowIndex = -1
    let activeFrameCapacity = -1
    let pauseController: ReturnType<typeof createRendererLoopPauseController> | null = null

    const isRendererSuspended = () => pauseController?.isPaused() ?? document.visibilityState === 'hidden'

    const cancelWakeTimer = () => {
      if (scheduledWakeTimerId !== 0) {
        window.clearTimeout(scheduledWakeTimerId)
        scheduledWakeTimerId = 0
      }
    }

    const cancelAnimationRequest = () => {
      if (animationFrameHandle !== 0) {
        window.cancelAnimationFrame(animationFrameHandle)
        animationFrameHandle = 0
      }
    }

    const clearScheduledTasks = () => {
      cancelWakeTimer()
      cancelAnimationRequest()
    }

    const scheduleRenderCycle = (delayMs = 0) => {
      if (isTerminated || isRendererSuspended() || animationFrameHandle !== 0 || scheduledWakeTimerId !== 0) {
        return
      }

      if (delayMs > 16) {
        scheduledWakeTimerId = window.setTimeout(() => {
          scheduledWakeTimerId = 0
          scheduleRenderCycle()
        }, delayMs)
        return
      }

      animationFrameHandle = window.requestAnimationFrame(renderFrame)
    }

    const requestAnimationAdvance = () => {
      if (isTerminated || isRendererSuspended()) {
        return
      }

      cancelWakeTimer()
      scheduleRenderCycle()
    }

    const onVisibilityOrFocusChange = () => {
      clearScheduledTasks()
      if (isRendererSuspended()) {
        return
      }

      lastFrameTimestamp = performance.now()
      lastPaintedFrame = -1
      requestAnimationAdvance()
    }

    const resolveRowIndex = (state: PetState): number => {
      const candidates = PET_STATE_CANONICAL_ALIASES[state] ?? [state]
      for (const alias of candidates) {
        const found = availableRows.indexOf(alias)
        if (found >= 0) {
          return found
        }
      }
      return 0
    }

    const resolveStateGeometry = (state: PetState): { row: number; count: number } => {
      const definedCount = stateFrameMap?.[state] ?? defaultFrames
      if (definedCount > 0) {
        return { row: resolveRowIndex(state), count: definedCount }
      }
      return { row: resolveRowIndex('idle'), count: Math.max(1, stateFrameMap?.idle ?? defaultFrames) }
    }

    const resolveRowGeometry = (rowName: string): { row: number; count: number } => {
      const rowIndex = availableRows.indexOf(rowName)
      const mappedState = SPRITE_ROW_TO_STATE_MAP[rowName]
      const frameCount = Math.max(
        1,
        rowFrameMap?.[rowName] ?? stateFrameMap?.[rowName] ?? (mappedState ? stateFrameMap?.[mappedState] : 0) ?? defaultFrames
      )
      return {
        row: rowIndex >= 0 ? rowIndex : resolveRowIndex(mappedState ?? 'idle'),
        count: frameCount
      }
    }

    const renderFrame = (timestamp: number) => {
      animationFrameHandle = 0
      if (isTerminated || isRendererSuspended()) {
        return
      }

      const explicitRow = rowOverrideRef.current
      const { row, count } = explicitRow ? resolveRowGeometry(explicitRow) : resolveStateGeometry(stateOverrideRef.current ?? currentPetStateRef.current)

      if (row !== activeRowIndex || count !== activeFrameCapacity) {
        activeRowIndex = row
        activeFrameCapacity = count
        currentFrameIndex = 0
        lastFrameTimestamp = timestamp
        lastPaintedFrame = -1
      }

      const stepIntervalMs = cycleDurationMs / count

      if (timestamp - lastFrameTimestamp >= stepIntervalMs) {
        currentFrameIndex += 1
        lastFrameTimestamp = timestamp
      }

      currentFrameIndex %= count

      if (!spritesheetImage.complete || spritesheetImage.naturalWidth <= 0) {
        return
      }

      if (currentFrameIndex !== lastPaintedFrame || row !== lastPaintedRow) {
        const sourceX = currentFrameIndex * frameWidth
        const sourceY = row * frameHeight

        context.clearRect(0, 0, canvas.width, canvas.height)
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
        context.drawImage(spritesheetImage, sourceX, sourceY, frameWidth, frameHeight, 0, 0, canvasBackingWidth, canvasBackingHeight)

        lastPaintedFrame = currentFrameIndex
        lastPaintedRow = row
      }

      scheduleRenderCycle(Math.max(0, stepIntervalMs - (timestamp - lastFrameTimestamp)))
    }

    triggerAnimationStepRef.current = requestAnimationAdvance

    const unsubscribePetState = $petState.listen(nextState => {
      currentPetStateRef.current = nextState
      requestAnimationAdvance()
    })

    spritesheetImage.addEventListener('load', requestAnimationAdvance)
    pauseController = createRendererLoopPauseController(onVisibilityOrFocusChange, { pauseWhenUnfocused })
    scheduleRenderCycle()

    return () => {
      isTerminated = true
      triggerAnimationStepRef.current = () => undefined
      clearScheduledTasks()
      spritesheetImage.removeEventListener('load', requestAnimationAdvance)
      pauseController?.dispose()
      unsubscribePetState()
    }
  }, [
    spritesheetImage,
    frameWidth,
    frameHeight,
    defaultFrames,
    stateFrameMap,
    rowFrameMap,
    cycleDurationMs,
    canvasBackingWidth,
    canvasBackingHeight,
    availableRows,
    pauseWhenUnfocused
  ])

  return (
    <canvas
      aria-label={info.displayName ? `${info.displayName} pet` : 'pet'}
      height={canvasBackingHeight}
      ref={canvasElementRef}
      style={{ height: renderedHeight, width: renderedWidth }}
      width={canvasBackingWidth}
    />
  )
}

export const PetSprite = memo(PetSpriteComponent)
