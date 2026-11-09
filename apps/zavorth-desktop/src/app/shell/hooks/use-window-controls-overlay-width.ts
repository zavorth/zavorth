import { useEffect, useState } from 'react'

export interface WindowControlsOverlayLike {
  visible: boolean
  getTitlebarAreaRect: () => DOMRect
  addEventListener: (type: 'geometrychange', callback: () => void) => void
  removeEventListener: (type: 'geometrychange', callback: () => void) => void
}

const resolveWindowControlsOverlay = (): WindowControlsOverlayLike | null =>
  (navigator as Navigator & { windowControlsOverlay?: WindowControlsOverlayLike })
    .windowControlsOverlay ?? null

function measureOverlayWidth(overlay: WindowControlsOverlayLike | null): number | null {
  const boundaryRect = overlay?.visible ? overlay.getTitlebarAreaRect() : null

  if (!boundaryRect?.width) {
    return null
  }

  const computedWidth = Math.round(window.innerWidth - boundaryRect.right)
  return computedWidth > 0 ? computedWidth : null
}

export function useWindowControlsOverlayWidth(): number | null {
  const [controlsWidth, setControlsWidth] = useState<number | null>(() =>
    measureOverlayWidth(resolveWindowControlsOverlay())
  )

  useEffect(() => {
    const overlayInstance = resolveWindowControlsOverlay()
    if (!overlayInstance) {
      return
    }

    const handleGeometryUpdate = () => {
      setControlsWidth(measureOverlayWidth(overlayInstance))
    }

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
