import { type CSSProperties, useEffect, useRef } from 'react'

import eggSheetUrl from './pet-egg-sheet.png'

const FRAME_DIMENSION = 32
const TOTAL_FRAMES_COUNT = 12
const BOUNCE_FRAMES_COUNT = 6
const HATCH_START_INDEX = 6
const BOUNCE_FRAME_DURATION_MS = 250
const HATCH_FRAME_DURATION_MS = 190
const MIN_REST_DURATION_MS = 2600
const MAX_REST_DURATION_MS = 6200

const OUTLINE_COLOR: [number, number, number] = [78, 66, 58]
const SHADOW_COLOR: [number, number, number] = [214, 198, 168]
const HIGHLIGHT_COLOR: [number, number, number] = [253, 249, 238]
const LUMINANCE_OUTLINE_CUTOFF = 46

const interpolateChannel = (start: number, end: number, ratio: number) => start + (end - start) * ratio

const PRECOMPUTED_CREME_LUT = (() => {
  const lutBuffer = new Uint8ClampedArray(256 * 3)

  for (let grey = 0; grey < 256; grey += 1) {
    const isDark = grey < LUMINANCE_OUTLINE_CUTOFF
    const ratio = isDark ? 0 : (grey - LUMINANCE_OUTLINE_CUTOFF) / (255 - LUMINANCE_OUTLINE_CUTOFF)
    const startVector = isDark ? OUTLINE_COLOR : SHADOW_COLOR
    const endVector = isDark ? OUTLINE_COLOR : HIGHLIGHT_COLOR
    lutBuffer.set(
      [
        interpolateChannel(startVector[0], endVector[0], ratio),
        interpolateChannel(startVector[1], endVector[1], ratio),
        interpolateChannel(startVector[2], endVector[2], ratio)
      ],
      grey * 3
    )
  }

  return lutBuffer
})()

let cachedEggSheetImage: HTMLImageElement | null = null
let pendingEggSheetPromise: Promise<HTMLImageElement> | null = null

function fetchEggSheet(): Promise<HTMLImageElement> {
  if (cachedEggSheetImage) {
    return Promise.resolve(cachedEggSheetImage)
  }

  if (pendingEggSheetPromise) {
    return pendingEggSheetPromise
  }

  pendingEggSheetPromise = new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      cachedEggSheetImage = img
      resolve(img)
    }
    img.onerror = reject
    img.src = eggSheetUrl
  })

  return pendingEggSheetPromise
}

export interface PixelEggSpriteProps {
  className?: string
  index?: number
  mode?: 'bounce' | 'hatch'
  onDone?: () => void
  size?: number
  style?: CSSProperties
}

export function PixelEggSprite({
  className,
  index = 0,
  mode = 'bounce',
  onDone,
  size = 64,
  style
}: PixelEggSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    let isTerminated = false
    let animationFrameHandle: number | null = null
    let timeoutTimerHandle: number | null = null

    const canvas = canvasRef.current
    if (!canvas) {
      return
    }

    const renderingContext = canvas.getContext('2d')
    if (!renderingContext) {
      return
    }

    renderingContext.imageSmoothingEnabled = false

    const offscreenBuffer = document.createElement('canvas')
    offscreenBuffer.width = FRAME_DIMENSION
    offscreenBuffer.height = FRAME_DIMENSION
    const offscreenContext = offscreenBuffer.getContext('2d', { willReadFrequently: true })
    if (!offscreenContext) {
      return
    }

    fetchEggSheet()
      .then(sheetImg => {
        if (isTerminated) {
          return
        }

        let currentFrameIndex = mode === 'hatch' ? HATCH_START_INDEX : 0
        let lastFrameTimestamp = performance.now()
        let restWaitDuration =
          MIN_REST_DURATION_MS + Math.random() * (MAX_REST_DURATION_MS - MIN_REST_DURATION_MS)

        const drawFrame = (frame: number) => {
          offscreenContext.clearRect(0, 0, FRAME_DIMENSION, FRAME_DIMENSION)
          offscreenContext.drawImage(
            sheetImg,
            0,
            frame * FRAME_DIMENSION,
            FRAME_DIMENSION,
            FRAME_DIMENSION,
            0,
            0,
            FRAME_DIMENSION,
            FRAME_DIMENSION
          )

          const pixelData = offscreenContext.getImageData(0, 0, FRAME_DIMENSION, FRAME_DIMENSION)
          const dataArray = pixelData.data

          for (let p = 0; p < dataArray.length; p += 4) {
            const alpha = dataArray[p + 3]
            if (alpha < 32) {
              continue
            }

            const luminance = Math.round(0.299 * dataArray[p] + 0.587 * dataArray[p + 1] + 0.114 * dataArray[p + 2])
            const lutOffset = luminance * 3

            dataArray[p] = PRECOMPUTED_CREME_LUT[lutOffset]
            dataArray[p + 1] = PRECOMPUTED_CREME_LUT[lutOffset + 1]
            dataArray[p + 2] = PRECOMPUTED_CREME_LUT[lutOffset + 2]
          }

          offscreenContext.putImageData(pixelData, 0, 0)

          renderingContext.clearRect(0, 0, canvas.width, canvas.height)
          renderingContext.drawImage(offscreenBuffer, 0, 0, canvas.width, canvas.height)
        }

        drawFrame(currentFrameIndex)

        const stepAnimation = (timestamp: number) => {
          if (isTerminated) {
            return
          }

          const elapsed = timestamp - lastFrameTimestamp

          if (mode === 'hatch') {
            if (elapsed >= HATCH_FRAME_DURATION_MS) {
              lastFrameTimestamp = timestamp
              currentFrameIndex += 1

              if (currentFrameIndex >= TOTAL_FRAMES_COUNT) {
                drawFrame(TOTAL_FRAMES_COUNT - 1)
                onDone?.()
                return
              }

              drawFrame(currentFrameIndex)
            }
            animationFrameHandle = requestAnimationFrame(stepAnimation)
            return
          }

          if (currentFrameIndex === 0) {
            if (elapsed >= restWaitDuration) {
              lastFrameTimestamp = timestamp
              currentFrameIndex = 1
              drawFrame(currentFrameIndex)
            }
          } else {
            if (elapsed >= BOUNCE_FRAME_DURATION_MS) {
              lastFrameTimestamp = timestamp
              currentFrameIndex = (currentFrameIndex + 1) % BOUNCE_FRAMES_COUNT
              if (currentFrameIndex === 0) {
                restWaitDuration =
                  MIN_REST_DURATION_MS + Math.random() * (MAX_REST_DURATION_MS - MIN_REST_DURATION_MS)
              }
              drawFrame(currentFrameIndex)
            }
          }

          animationFrameHandle = requestAnimationFrame(stepAnimation)
        }

        animationFrameHandle = requestAnimationFrame(stepAnimation)
      })
      .catch(() => undefined)

    return () => {
      isTerminated = true
      if (animationFrameHandle !== null) {
        cancelAnimationFrame(animationFrameHandle)
      }
      if (timeoutTimerHandle !== null) {
        clearTimeout(timeoutTimerHandle)
      }
    }
  }, [mode, onDone])

  return (
    <canvas
      className={className}
      height={size}
      ref={canvasRef}
      style={{ imageRendering: 'pixelated', ...style }}
      width={size}
    />
  )
}
