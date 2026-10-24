import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  useCallback,
  useRef,
  useState
} from 'react'

import { isSmartZoomWheel } from '@/lib/trackpad-gestures'

interface TransformState {
  scale: number
  x: number
  y: number
}

const MINIMUM_ZOOM_SCALE = 0.25
const MAXIMUM_ZOOM_SCALE = 8
const WHEEL_ZOOM_FACTOR = 1.1
const BUTTON_ZOOM_FACTOR = 1.25

const clampZoomScale = (scale: number): number =>
  Math.min(MAXIMUM_ZOOM_SCALE, Math.max(MINIMUM_ZOOM_SCALE, scale))

export function useZoomPan() {
  const [transform, setTransform] = useState<TransformState>({ scale: 1, x: 0, y: 0 })
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null)
  const [isPanningActive, setIsPanningActive] = useState(false)

  const applyZoomAtCoordinates = useCallback((factor: number, cx = 0, cy = 0) => {
    setTransform(prev => {
      const nextScale = clampZoomScale(prev.scale * factor)
      const ratio = nextScale / prev.scale

      return {
        scale: nextScale,
        x: cx - ratio * (cx - prev.x),
        y: cy - ratio * (cy - prev.y)
      }
    })
  }, [])

  const handleWheel = useCallback(
    (event: ReactWheelEvent) => {
      event.preventDefault()

      if (isSmartZoomWheel(event)) {
        setTransform({ scale: 1, x: 0, y: 0 })
        return
      }

      const rect = event.currentTarget.getBoundingClientRect()
      const centerX = event.clientX - rect.left - rect.width / 2
      const centerY = event.clientY - rect.top - rect.height / 2

      applyZoomAtCoordinates(event.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR, centerX, centerY)
    },
    [applyZoomAtCoordinates]
  )

  const handlePointerDown = useCallback((event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    setTransform(prev => {
      dragOriginRef.current = { x: event.clientX - prev.x, y: event.clientY - prev.y }
      return prev
    })
    setIsPanningActive(true)
  }, [])

  const handlePointerMove = useCallback((event: ReactPointerEvent) => {
    if (!dragOriginRef.current) {
      return
    }

    const start = dragOriginRef.current
    setTransform(prev => ({ ...prev, x: event.clientX - start.x, y: event.clientY - start.y }))
  }, [])

  const handlePointerEnd = useCallback(() => {
    dragOriginRef.current = null
    setIsPanningActive(false)
  }, [])

  const resetTransform = useCallback(() => setTransform({ scale: 1, x: 0, y: 0 }), [])
  const zoomIn = useCallback(() => applyZoomAtCoordinates(BUTTON_ZOOM_FACTOR), [applyZoomAtCoordinates])
  const zoomOut = useCallback(() => applyZoomAtCoordinates(1 / BUTTON_ZOOM_FACTOR), [applyZoomAtCoordinates])

  const styleProperties: CSSProperties = {
    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`
  }

  return {
    panning: isPanningActive,
    reset: resetTransform,
    scale: transform.scale,
    stageProps: {
      onPointerDown: handlePointerDown,
      onPointerLeave: handlePointerEnd,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerEnd,
      onWheel: handleWheel
    },
    style: styleProperties,
    zoomIn,
    zoomOut
  }
}
