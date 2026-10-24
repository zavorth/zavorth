import { useEffect, useState } from 'react'

interface WindowControlsOverlayLike {
  visible: boolean
  getTitlebarAreaRect: () => DOMRect
  addEventListener: (type: 'geometrychange', cb: () => void) => void
  removeEventListener: (type: 'geometrychange', cb: () => void) => void
}

const resolveControlsOverlay = (): WindowControlsOverlayLike | null =>
  (navigator as Navigator & { windowControlsOverlay?: WindowControlsOverlayLike }).windowControlsOverlay ?? null

function measureControlsOverlayWidth(wcoInstance: WindowControlsOverlayLike | null): number | null {
  const boundingRectangle = wcoInstance?.visible ? wcoInstance.getTitlebarAreaRect() : null

  if (!boundingRectangle?.width) {
    return null
  }

  const computedWidth = Math.round(window.innerWidth - boundingRectangle.right)
  return computedWidth > 0 ? computedWidth : null
}

export function useWindowControlsOverlayWidth(): number | null {
  const [controlsWidth, setControlsWidth] = useState<number | null>(() =>
    measureControlsOverlayWidth(resolveControlsOverlay())
  )

  useEffect(() => {
    const overlayInstance = resolveControlsOverlay()

    if (!overlayInstance) {
      return
    }

    const handleGeometryUpdate = () => setControlsWidth(measureControlsOverlayWidth(overlayInstance))

    overlayInstance.addEventListener('geometrychange', handleGeometryUpdate)
    window.addEventListener('resize', handleGeometryUpdate)
    handleGeometryUpdate()

    return () => {
      overlayInstance.removeEventListener('geometrychange', handleGeometryUpdate)
      window.removeEventListener('resize', handleGeometryUpdate)
    }
  }, [])

  return controlsWidth
}
