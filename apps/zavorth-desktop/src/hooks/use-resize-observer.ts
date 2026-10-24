import { type RefObject, useLayoutEffect, useRef } from 'react'

type ResizeCallback = (entries: readonly ResizeObserverEntry[]) => void

const elementHandlerRegistry = new WeakMap<Element, Set<ResizeCallback>>()
let sharedObserverInstance: ResizeObserver | null = null

function getOrCreateSharedObserver(): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') {
    return null
  }

  if (!sharedObserverInstance) {
    sharedObserverInstance = new ResizeObserver((entries: ResizeObserverEntry[]) => {
      const batchedDispatches = new Map<ResizeCallback, ResizeObserverEntry[]>()

      for (const entry of entries) {
        const registeredHandlers = elementHandlerRegistry.get(entry.target)
        if (!registeredHandlers) {
          continue
        }

        for (const handler of registeredHandlers) {
          let list = batchedDispatches.get(handler)
          if (!list) {
            list = []
            batchedDispatches.set(handler, list)
          }
          list.push(entry)
        }
      }

      for (const [handler, handlerEntries] of batchedDispatches) {
        handler(handlerEntries)
      }
    })
  }

  return sharedObserverInstance
}

export function useResizeObserver(
  onResize: ResizeCallback,
  ...targetRefs: readonly RefObject<Element | null>[]
): void {
  const latestRefs = useRef(targetRefs)
  latestRefs.current = targetRefs

  useLayoutEffect(() => {
    const observer = getOrCreateSharedObserver()

    if (!observer) {
      onResize([])
      return
    }

    const trackedElements: Element[] = []

    for (const ref of latestRefs.current) {
      const el = ref.current
      if (!el) {
        continue
      }

      const existingSet = elementHandlerRegistry.get(el)
      if (existingSet) {
        existingSet.add(onResize)
      } else {
        elementHandlerRegistry.set(el, new Set([onResize]))
        observer.observe(el)
      }

      trackedElements.push(el)
    }

    if (trackedElements.length === 0) {
      return
    }

    return () => {
      for (const el of trackedElements) {
        const handlerSet = elementHandlerRegistry.get(el)
        if (!handlerSet) {
          continue
        }

        handlerSet.delete(onResize)
        if (handlerSet.size === 0) {
          elementHandlerRegistry.delete(el)
          observer.unobserve(el)
        }
      }
    }
  }, [onResize])
}
