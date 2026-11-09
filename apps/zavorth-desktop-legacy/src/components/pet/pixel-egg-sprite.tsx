import { type CSSProperties, useEffect, useRef } from 'react'

import eggSheetUrl from './pet-egg-sheet.png'

const SPRITE_FRAME_SIZE = 32
const TOTAL_FRAME_COUNT = 12
const BOUNCE_FRAME_COUNT = 6
const HATCH_FRAME_START = 6

const DEFAULT_BOUNCE_INTERVAL_MS = 250
const DEFAULT_HATCH_INTERVAL_MS = 190
const MIN_REST_DURATION_MS = 2600
const MAX_REST_DURATION_MS = 6200

const PALETTE_OUTLINE: readonly [number, number, number] = [78, 66, 58]
const PALETTE_SHADOW: readonly [number, number, number] = [214, 198, 168]
const PALETTE_HIGHLIGHT: readonly [number, number, number] = [253, 249, 238]
const LUMINANCE_OUTLINE_CUTOFF = 46

function interpolateColorChannel(start: number, target: number, progress: number): number {
  return start + (target - start) * progress
}

const CREME_LOOKUP_TABLE = (() => {
  const table = new Uint8ClampedArray(256 * 3)

  for (let luminance = 0; luminance < 256; luminance++) {
    const isDarkEdge = luminance < LUMINANCE_OUTLINE_CUTOFF
    const ratio = isDarkEdge ? 0 : (luminance - LUMINANCE_OUTLINE_CUTOFF) / (255 - LUMINANCE_OUTLINE_CUTOFF)
    const fromColor = isDarkEdge ? PALETTE_OUTLINE : PALETTE_SHADOW
    const toColor = isDarkEdge ? PALETTE_OUTLINE : PALETTE_HIGHLIGHT

    const offset = luminance * 3
    table[offset] = interpolateColorChannel(fromColor[0], toColor[0], ratio)
    table[offset + 1] = interpolateColorChannel(fromColor[1], toColor[1], ratio)
    table[offset + 2] = interpolateColorChannel(fromColor[2], toColor[2], ratio)
  }

  return table
})()

let cachedSheetImage: HTMLImageElement | null = null
let sheetImageLoadingPromise: Promise<HTMLImageElement> | null = null

function fetchEggSpritesheet(): Promise<HTMLImageElement> {
  if (cachedSheetImage?.complete) {
    return Promise.resolve(cachedSheetImage)
  }

  if (!sheetImageLoadingPromise) {
    sheetImageLoadingPromise = new Promise((resolve, reject) => {
      const asset = new Image()

      asset.onload = () => {
        cachedSheetImage = asset
        resolve(asset)
      }

      asset.onerror = reject
      asset.src = eggSheetUrl
    })
  }

  return sheetImageLoadingPromise
}

export interface PixelEggSpriteProps {
  mode: 'bounce' | 'hatch'
  size: number
  index?: number
  className?: string
  style?: CSSProperties
  onDone?: () => void
}

export function PixelEggSprite({ mode, size, index = 0, className, style, onDone }: PixelEggSpriteProps) {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null)
  const onDoneCallbackRef = useRef(onDone)
  onDoneCallbackRef.current = onDone

  useEffect(() => {
    const canvas = canvasElementRef.current
    const context = canvas?.getContext('2d')

    if (!canvas || !context) {
      return
    }

    const deviceRatio = Math.min(window.devicePixelRatio || 1, 3)
    const physicalDimension = Math.round(size * deviceRatio)
    canvas.width = physicalDimension
    canvas.height = physicalDimension

    const lastFrameIndex = TOTAL_FRAME_COUNT - 1
    const frameSpeedJitter = 0.85 + Math.random() * 0.3
    const baseFrameInterval = (mode === 'bounce' ? DEFAULT_BOUNCE_INTERVAL_MS : DEFAULT_HATCH_INTERVAL_MS) * frameSpeedJitter
    const computeRestInterval = () => MIN_REST_DURATION_MS + Math.random() * (MAX_REST_DURATION_MS - MIN_REST_DURATION_MS)
    const initialDelay = ((index % 4) + 1) * (MIN_REST_DURATION_MS / 4) + Math.random() * MIN_REST_DURATION_MS

    const offscreenCanvas = document.createElement('canvas')
    offscreenCanvas.width = SPRITE_FRAME_SIZE
    offscreenCanvas.height = SPRITE_FRAME_SIZE
    const offscreenContext = offscreenCanvas.getContext('2d', { willReadFrequently: true })

    let activeSheet: HTMLImageElement | null = null

    const paintFrame = (frameIndex: number) => {
      if (!activeSheet || !offscreenContext) {
        return
      }

      offscreenContext.clearRect(0, 0, SPRITE_FRAME_SIZE, SPRITE_FRAME_SIZE)
      offscreenContext.imageSmoothingEnabled = false
      offscreenContext.drawImage(
        activeSheet,
        0,
        frameIndex * SPRITE_FRAME_SIZE,
        SPRITE_FRAME_SIZE,
        SPRITE_FRAME_SIZE,
        0,
        0,
        SPRITE_FRAME_SIZE,
        SPRITE_FRAME_SIZE
      )

      const pixelBuffer = offscreenContext.getImageData(0, 0, SPRITE_FRAME_SIZE, SPRITE_FRAME_SIZE)
      const data = pixelBuffer.data

      for (let ptr = 0; ptr < data.length; ptr += 4) {
        if (data[ptr + 3] === 0) {
          continue
        }

        const lutIndex = data[ptr] * 3
        data[ptr] = CREME_LOOKUP_TABLE[lutIndex]
        data[ptr + 1] = CREME_LOOKUP_TABLE[lutIndex + 1]
        data[ptr + 2] = CREME_LOOKUP_TABLE[lutIndex + 2]
      }

      offscreenContext.putImageData(pixelBuffer, 0, 0)

      context.clearRect(0, 0, physicalDimension, physicalDimension)
      context.imageSmoothingEnabled = false
      context.drawImage(offscreenCanvas, 0, 0, SPRITE_FRAME_SIZE, SPRITE_FRAME_SIZE, 0, 0, physicalDimension, physicalDimension)
    }

    let animationFrameId: number | null = null
    let timerWakeId: number | null = null
    let isTerminated = false
    let currentStep = 0
    let isHatchCompleted = false
    let isResting = mode === 'bounce'
    let nextScheduledTime = 0
    let lastHatchTime = 0
    let hasHatchBegun = false

    const cancelActiveTimer = () => {
      if (timerWakeId !== null) {
        window.clearTimeout(timerWakeId)
        timerWakeId = null
      }
    }

    const cancelActiveRaf = () => {
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId)
        animationFrameId = null
      }
    }

    let scheduleNextFrame: (delayMs?: number) => void

    const onFrameTick = (timestamp: number) => {
      animationFrameId = null

      if (isTerminated || !activeSheet) {
        return
      }

      if (mode === 'hatch') {
        if (!hasHatchBegun) {
          hasHatchBegun = true
          lastHatchTime = timestamp
          currentStep = HATCH_FRAME_START
          paintFrame(currentStep)
          scheduleNextFrame(baseFrameInterval)
          return
        }

        const remainingMs = baseFrameInterval - (timestamp - lastHatchTime)
        if (remainingMs > 0) {
          scheduleNextFrame(remainingMs)
          return
        }

        lastHatchTime = timestamp
        currentStep = Math.min(currentStep + 1, lastFrameIndex)
        paintFrame(currentStep)

        if (currentStep >= lastFrameIndex) {
          if (!isHatchCompleted) {
            isHatchCompleted = true
            onDoneCallbackRef.current?.()
          }
          return
        }

        scheduleNextFrame(baseFrameInterval)
        return
      }

      if (!nextScheduledTime) {
        paintFrame(0)
        nextScheduledTime = timestamp + initialDelay
        scheduleNextFrame(initialDelay)
        return
      }

      if (timestamp < nextScheduledTime) {
        scheduleNextFrame(nextScheduledTime - timestamp)
        return
      }

      if (isResting) {
        isResting = false
        currentStep = 0
        paintFrame(0)
        nextScheduledTime = timestamp + baseFrameInterval
        scheduleNextFrame(baseFrameInterval)
        return
      }

      currentStep += 1

      if (currentStep >= BOUNCE_FRAME_COUNT) {
        isResting = true
        paintFrame(0)
        const pauseDuration = computeRestInterval()
        nextScheduledTime = timestamp + pauseDuration
        scheduleNextFrame(pauseDuration)
        return
      }

      paintFrame(currentStep)
      nextScheduledTime = timestamp + baseFrameInterval
      scheduleNextFrame(baseFrameInterval)
    }

    scheduleNextFrame = (delayMs = 0) => {
      if (isTerminated || animationFrameId !== null || timerWakeId !== null) {
        return
      }

      if (delayMs > 16) {
        timerWakeId = window.setTimeout(() => {
          timerWakeId = null
          scheduleNextFrame()
        }, delayMs)
        return
      }

      animationFrameId = window.requestAnimationFrame(onFrameTick)
    }

    void fetchEggSpritesheet().then(loadedAsset => {
      activeSheet = loadedAsset
      scheduleNextFrame()
    })

    return () => {
      isTerminated = true
      cancelActiveTimer()
      cancelActiveRaf()
    }
  }, [mode, size, index])

  return (
    <canvas
      className={className}
      ref={canvasElementRef}
      style={{ width: size, height: size, imageRendering: 'pixelated', ...style }}
    />
  )
}
