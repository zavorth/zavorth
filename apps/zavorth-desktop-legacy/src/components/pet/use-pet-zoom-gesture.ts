import { type RefObject, useEffect } from 'react'

import { $petInfo } from '@/store/pet'
import { nextScaleFromWheel, PET_SCALE_DEFAULT } from '@/store/pet-gallery'

export interface PetZoomAnchor {
  clientX: number
  clientY: number
  ratio: number
}

export function usePetZoomGesture<T extends HTMLElement>(
  ref: RefObject<T | null>,
  onScale: (scale: number, anchor: PetZoomAnchor) => void,
  ready: boolean
): void {
  useEffect(() => {
    const element = ref.current
    if (!element || !ready) {
      return
    }

    const handleWheelZoom = (event: WheelEvent) => {
      if (!event.altKey) {
        return
      }

      event.preventDefault()

      const currentScale = $petInfo.get().scale ?? PET_SCALE_DEFAULT
      const updatedScale = nextScaleFromWheel(currentScale, event.deltaY)
      onScale(updatedScale, {
        clientX: event.clientX,
        clientY: event.clientY,
        ratio: updatedScale / currentScale
      })
    }

    element.addEventListener('wheel', handleWheelZoom, { passive: false })
    return () => element.removeEventListener('wheel', handleWheelZoom)
  }, [ref, onScale, ready])
}
