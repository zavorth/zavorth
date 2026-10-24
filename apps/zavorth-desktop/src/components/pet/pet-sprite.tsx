import { memo, useEffect, useMemo, useRef, useState } from 'react'

import { createRendererLoopPauseController } from '@/lib/renderer-loop-pause'
import { $petState, type PetInfo, type PetState } from '@/store/pet'

const DEFAULT_FRAME_W = 192
const DEFAULT_FRAME_H = 208
const DEFAULT_FRAMES = 6
const DEFAULT_LOOP_MS = 1100
const DEFAULT_SCALE = 0.33

function readDevicePixelRatio(): number {
  const currentRatio = window.devicePixelRatio
  return Number.isFinite(currentRatio) && currentRatio > 0 ? currentRatio : 1
}

function useDevicePixelRatio(): number {
  const [pixelRatio, setPixelRatio] = useState(readDevicePixelRatio)

  useEffect(() => {
    let mediaResolutionQuery: MediaQueryList | null = null

    const handleDisplayChange = () => {
      mediaResolutionQuery?.removeEventListener('change', handleDisplayChange)
      const nextRatio = readDevicePixelRatio()
      setPixelRatio(prev => (prev === nextRatio ? prev : nextRatio))

      mediaResolutionQuery =
        typeof window.matchMedia === 'function' ? window.matchMedia(`(resolution: ${nextRatio}dppx)`) : null
      mediaResolutionQuery?.addEventListener('change', handleDisplayChange)
    }

    window.addEventListener('resize', handleDisplayChange)
    window.visualViewport?.addEventListener('resize', handleDisplayChange)
    handleDisplayChange()

    return () => {
      mediaResolutionQuery?.removeEventListener('change', handleDisplayChange)
      window.removeEventListener('resize', handleDisplayChange)
      window.visualViewport?.removeEventListener('resize', handleDisplayChange)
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

const STATE_ALIASES: Record<PetState, string[]> = {
  failed: ['failed'],
  idle: ['idle'],
  jump: ['jump', 'jumping'],
  review: ['review'],
  run: ['run', 'running'],
  waiting: ['waiting'],
  wave: ['wave', 'waving']
}

const ROW_TO_STATE: Record<string, PetState> = {
  failed: 'failed',
  idle: 'idle',
  jump: 'jump',
  jumping: 'jump',
  review: 'review',
  run: 'run',
  running: 'run',
  'running-left': 'run',
  'running-right': 'run',
  waiting: 'waiting',
  wave: 'wave',
  waving: 'wave'
}

export function roamWalkRow(direction: -1 | 0 | 1, stateRows?: string[]): { row?: string; mirror: boolean } {
  if (direction === 0) {
    return { mirror: false }
  }

  const validRows = stateRows ?? DEFAULT_STATE_ROWS
  const supportsLeft = validRows.includes('running-left')
  const supportsRight = validRows.includes('running-right')

  if (direction > 0) {
    if (supportsRight) {
      return { mirror: false, row: 'running-right' }
    }
    if (supportsLeft) {
      return { mirror: true, row: 'running-left' }
    }
    return { mirror: true }
  }

  if (supportsLeft) {
    return { mirror: false, row: 'running-left' }
  }
  if (supportsRight) {
    return { mirror: true, row: 'running-right' }
  }

  return { mirror: false }
}

interface PetSpriteProps {
  info: PetInfo
  pauseWhenUnfocused?: boolean
  zoom?: number
  stateOverride?: PetState
  rowOverride?: string
}

function PetSpriteImpl({ info, zoom = 1, stateOverride, rowOverride, pauseWhenUnfocused = false }: PetSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stateRef = useRef<PetState>($petState.get())
  const overrideRef = useRef<PetState | undefined>(stateOverride)
  const rowOverrideRef = useRef<string | undefined>(rowOverride)
  const kickAnimationRef = useRef<() => void>(() => undefined)

  useEffect(() => {
    overrideRef.current = stateOverride
    kickAnimationRef.current()
  }, [stateOverride])

  useEffect(() => {
    rowOverrideRef.current = rowOverride
    kickAnimationRef.current()
  }, [rowOverride])

  const frameWidth = info.frameW ?? DEFAULT_FRAME_W
  const frameHeight = info.frameH ?? DEFAULT_FRAME_H
  const framesPerState = info.framesPerState ?? DEFAULT_FRAMES
  const framesByState = info.framesByState
  const framesByRow = info.framesByRow
  const loopDurationMs = info.loopMs ?? DEFAULT_LOOP_MS
  const petScale = (info.scale ?? DEFAULT_SCALE) * zoom
  const registeredRows = info.stateRows ?? DEFAULT_STATE_ROWS
  const currentDpr = useDevicePixelRatio()

  const renderedWidth = Math.round(frameWidth * petScale)
  const renderedHeight = Math.round(frameHeight * petScale)
  const backingWidth = Math.max(1, Math.round(renderedWidth * currentDpr))
  const backingHeight = Math.max(1, Math.round(renderedHeight * currentDpr))

  const spriteImage = useMemo(() => {
    if (!info.spritesheetBase64) {
      return null
    }

    const img = new Image()
    img.src = info.spritesheetBase64.startsWith('data:')
      ? info.spritesheetBase64
      : `data:image/png;base64,${info.spritesheetBase64}`
    return img
  }, [info.spritesheetBase64])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !spriteImage) {
      return
    }

    const context = canvas.getContext('2d')
    if (!context) {
      return
    }

    let isDisposed = false
    let currentFrame = 0
    let lastStepTimestamp = 0
    let scheduledTimerHandle: number | null = null
    let activeAnimationFrame = 0
    let renderedFrame = -1
    let renderedRow = -1
    let currentActiveRow = -1
    let currentActiveCount = framesPerState
    let pauseLoopController: ReturnType<typeof createRendererLoopPauseController> | null = null

    const isRendererPaused = () => Boolean(pauseLoopController?.isPaused())

    const handleVisibilityUpdate = () => {
      if (isRendererPaused()) {
        clearScheduledExecution()
        return
      }

      lastStepTimestamp = performance.now()
      scheduleNextStep()
    }

    const clearScheduledExecution = () => {
      if (scheduledTimerHandle !== null) {
        window.clearTimeout(scheduledTimerHandle)
        scheduledTimerHandle = null
      }
      if (activeAnimationFrame !== 0) {
        window.cancelAnimationFrame(activeAnimationFrame)
        activeAnimationFrame = 0
      }
    }

    const scheduleNextStep = (delayOffsetMs = 0) => {
      if (isDisposed || isRendererPaused()) {
        return
      }

      clearScheduledExecution()

      if (delayOffsetMs <= 0) {
        activeAnimationFrame = window.requestAnimationFrame(renderAnimationFrame)
        return
      }

      scheduledTimerHandle = window.setTimeout(() => {
        scheduledTimerHandle = null
        if (isDisposed || isRendererPaused()) {
          return
        }
        activeAnimationFrame = window.requestAnimationFrame(renderAnimationFrame)
      }, delayOffsetMs)
    }

    const retriggerAnimation = () => {
      if (isDisposed || isRendererPaused()) {
        return
      }
      lastStepTimestamp = performance.now()
      scheduleNextStep()
    }

    const findRowIndexForState = (state: PetState): number => {
      const aliasCandidates = STATE_ALIASES[state] ?? [state]
      for (let i = 0; i < aliasCandidates.length; i += 1) {
        const foundIndex = registeredRows.indexOf(aliasCandidates[i])
        if (foundIndex >= 0) {
          return foundIndex
        }
      }
      return 0
    }

    const resolveStateConfig = (state: PetState): { row: number; count: number } => {
      const explicitCount = framesByState?.[state] ?? framesPerState
      if (explicitCount > 0) {
        return { count: explicitCount, row: findRowIndexForState(state) }
      }
      return {
        count: Math.max(1, framesByState?.idle ?? framesPerState),
        row: findRowIndexForState('idle')
      }
    }

    const resolveNamedRowConfig = (rowName: string): { row: number; count: number } => {
      const rowIndex = registeredRows.indexOf(rowName)
      const mappedState = ROW_TO_STATE[rowName]
      const frameCount = Math.max(
        1,
        framesByRow?.[rowName] ??
          framesByState?.[rowName] ??
          (mappedState ? framesByState?.[mappedState] : 0) ??
          framesPerState
      )

      return {
        count: frameCount,
        row: rowIndex >= 0 ? rowIndex : findRowIndexForState(mappedState ?? 'idle')
      }
    }

    const renderAnimationFrame = (now: number) => {
      activeAnimationFrame = 0

      if (isDisposed || isRendererPaused()) {
        return
      }

      const explicitRow = rowOverrideRef.current
      const { row, count } = explicitRow
        ? resolveNamedRowConfig(explicitRow)
        : resolveStateConfig(overrideRef.current ?? stateRef.current)

      if (row !== currentActiveRow || count !== currentActiveCount) {
        currentActiveRow = row
        currentActiveCount = count
        currentFrame = 0
        lastStepTimestamp = now
        renderedFrame = -1
      }

      const frameStepMs = loopDurationMs / count

      if (now - lastStepTimestamp >= frameStepMs) {
        currentFrame += 1
        lastStepTimestamp = now
      }

      currentFrame %= count

      if (!spriteImage.complete || spriteImage.naturalWidth <= 0) {
        return
      }

      if (currentFrame !== renderedFrame || row !== renderedRow) {
        const sourceX = currentFrame * frameWidth
        const sourceY = row * frameHeight
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
        context.drawImage(spriteImage, sourceX, sourceY, frameWidth, frameHeight, 0, 0, backingWidth, backingHeight)
        renderedFrame = currentFrame
        renderedRow = row
      }

      scheduleNextStep(Math.max(0, frameStepMs - (now - lastStepTimestamp)))
    }

    kickAnimationRef.current = retriggerAnimation

    const unsubscribePetState = $petState.listen(nextState => {
      stateRef.current = nextState
      retriggerAnimation()
    })

    spriteImage.addEventListener('load', retriggerAnimation)
    pauseLoopController = createRendererLoopPauseController(handleVisibilityUpdate, { pauseWhenUnfocused })
    scheduleNextStep()

    return () => {
      isDisposed = true
      kickAnimationRef.current = () => undefined
      clearScheduledExecution()
      spriteImage.removeEventListener('load', retriggerAnimation)
      pauseLoopController?.dispose()
      unsubscribePetState()
    }
  }, [
    spriteImage,
    frameWidth,
    frameHeight,
    framesPerState,
    framesByState,
    framesByRow,
    loopDurationMs,
    backingWidth,
    backingHeight,
    registeredRows,
    pauseWhenUnfocused
  ])

  return (
    <canvas
      aria-label={info.displayName ? `${info.displayName} pet` : 'pet'}
      height={backingHeight}
      ref={canvasRef}
      style={{ height: renderedHeight, width: renderedWidth }}
      width={backingWidth}
    />
  )
}

export const PetSprite = memo(PetSpriteImpl)
