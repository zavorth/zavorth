import { type MouseEvent as ReactMouseEvent, type RefObject, useState } from 'react'

const IGNORED_ELEMENT_SELECTORS = 'button,input,textarea,select,a,[role="button"],[draggable="true"]'
const SCROLLBAR_THRESHOLD_PX = 16

export interface GrabScroll {
  grabbing: boolean
  onMouseDown: (event: ReactMouseEvent) => void
}

export function useGrabScroll(scrollContainerRef: RefObject<HTMLElement | null>): GrabScroll {
  const [isPanning, setIsPanning] = useState(false)

  const handleMouseDown = (event: ReactMouseEvent) => {
    const node = scrollContainerRef.current

    if (event.button !== 0 || !node) {
      return
    }

    const hasHorizontalOverflow = node.scrollWidth > node.clientWidth
    const hasVerticalOverflow = node.scrollHeight > node.clientHeight

    if (!hasHorizontalOverflow && !hasVerticalOverflow) {
      return
    }

    const targetElement = event.target as HTMLElement | null
    if (targetElement?.closest(IGNORED_ELEMENT_SELECTORS)) {
      return
    }

    const bounding = node.getBoundingClientRect()
    const clickedNearHorizontalGutter = hasHorizontalOverflow && event.clientY >= bounding.bottom - SCROLLBAR_THRESHOLD_PX
    const clickedNearVerticalGutter = hasVerticalOverflow && event.clientX >= bounding.right - SCROLLBAR_THRESHOLD_PX

    if (clickedNearHorizontalGutter || clickedNearVerticalGutter) {
      return
    }

    const initialViewport = {
      x: event.clientX,
      y: event.clientY,
      scrollX: node.scrollLeft,
      scrollY: node.scrollTop
    }

    setIsPanning(true)

    const handlePointerMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - initialViewport.x
      const deltaY = moveEvent.clientY - initialViewport.y

      node.scrollLeft = initialViewport.scrollX - deltaX
      node.scrollTop = initialViewport.scrollY - deltaY
      moveEvent.preventDefault()
    }

    const handlePointerRelease = () => {
      setIsPanning(false)
      window.removeEventListener('mousemove', handlePointerMove)
      window.removeEventListener('mouseup', handlePointerRelease)
      window.removeEventListener('blur', handlePointerRelease)
    }

    window.addEventListener('mousemove', handlePointerMove)
    window.addEventListener('mouseup', handlePointerRelease, { once: true })
    window.addEventListener('blur', handlePointerRelease, { once: true })
    event.preventDefault()
  }

  return {
    grabbing: isPanning,
    onMouseDown: handleMouseDown
  }
}
