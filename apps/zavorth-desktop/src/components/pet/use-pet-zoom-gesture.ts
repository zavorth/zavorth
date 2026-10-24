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

    const handleWheelEvent = (event: WheelEvent) => {
      if (!event.altKey) {
        return
      }

      event.preventDefault()

      const baseScale = $petInfo.get().scale ?? PET_SCALE_DEFAULT
      const calculatedScale = nextScaleFromWheel(baseScale, event.deltaY)
      onScale(calculatedScale, {
        clientX: event.clientX,
        clientY: event.clientY,
        ratio: calculatedScale / baseScale
      })
    }

    element.addEventListener('wheel', handleWheelEvent, { passive: false })

    return () => element.removeEventListener('wheel', handleWheelEvent)
  }, [ref, onScale, ready])
}
