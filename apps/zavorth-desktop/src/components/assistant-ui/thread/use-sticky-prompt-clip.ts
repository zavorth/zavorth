import { type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react'

const GROUP_SELECTOR = '[data-slot="aui_message-group"]'
const PROMPT_SELECTOR = '[data-slot="aui_user-message-root"]'
const CLIP_PROP = '--sticky-prompt-clip'

export interface StickyPromptClipOptions {
  contentRef: RefObject<HTMLElement | null>
  scrollRef: RefObject<HTMLElement | null>
  paneVisible: boolean
  rows: ReactNode
}

export function useStickyPromptClip({ contentRef, scrollRef, paneVisible, rows }: StickyPromptClipOptions) {
  const controller = useRef<ReturnType<typeof observeStickyPromptClip> | null>(null)

  useLayoutEffect(() => {
    const viewport = scrollRef.current
    const content = contentRef.current
    const previous = controller.current

    if (!paneVisible || previous?.viewport !== viewport || previous?.content !== content) {
      previous?.dispose()
      controller.current = null
    }

    if (paneVisible && viewport && content) {
      controller.current ??= observeStickyPromptClip(viewport, content)
      controller.current.reconcile()
    }
  }, [contentRef, scrollRef, paneVisible, rows])

  useLayoutEffect(
    () => () => {
      controller.current?.dispose()
      controller.current = null
    },
    []
  )
}

function observeStickyPromptClip(viewport: HTMLElement, content: HTMLElement) {
  const observedGroups = new Set<HTMLElement>()
  const visibleGroups = new Set<HTMLElement>()
  const clippedElements = new Set<HTMLElement>()
  let frame = 0

  const measureClips = () => {
    frame = 0
    const viewportTop = viewport.getBoundingClientRect().top
    const nextClips = new Map<HTMLElement, number>()
    let activePrompt: HTMLElement | null = null
    let exclusionBottom = viewportTop

    for (const group of visibleGroups) {
      const prompt = group.querySelector<HTMLElement>(PROMPT_SELECTOR)
      if (!prompt) {
        continue
      }

      const promptRect = prompt.getBoundingClientRect()
      const stickyTop = Number.parseFloat(getComputedStyle(prompt).top) || 0

      if (promptRect.top > viewportTop + stickyTop + 1 || promptRect.bottom <= viewportTop) {
        continue
      }

      if (!activePrompt || activePrompt.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING) {
        activePrompt = prompt
        exclusionBottom = promptRect.bottom
      }
    }

    if (activePrompt) {
      const collectClipped = (element: HTMLElement) => {
        if (element === activePrompt) {
          return
        }

        if (element.contains(activePrompt)) {
          for (const child of element.children) {
            if (child instanceof HTMLElement) {
              collectClipped(child)
            }
          }
          return
        }

        const rect = element.getBoundingClientRect()
        if (rect.height > 0 && rect.top < exclusionBottom) {
          nextClips.set(element, Math.min(rect.height, exclusionBottom - rect.top))
        }
      }

      for (const group of visibleGroups) {
        for (const child of group.children) {
          if (child instanceof HTMLElement) {
            collectClipped(child)
          }
        }
      }
    }

    for (const element of clippedElements) {
      if (!nextClips.has(element)) {
        element.style.removeProperty(CLIP_PROP)
        element.removeAttribute('data-sticky-prompt-clip')
      }
    }

    clippedElements.clear()

    for (const [element, inset] of nextClips) {
      const value = `${inset}px`
      if (element.style.getPropertyValue(CLIP_PROP) !== value) {
        element.style.setProperty(CLIP_PROP, value)
        element.setAttribute('data-sticky-prompt-clip', '')
      }
      clippedElements.add(element)
    }
  }

  const scheduleMeasure = () => {
    if (!frame) {
      frame = requestAnimationFrame(measureClips)
    }
  }

  const resizeObserver = new ResizeObserver(scheduleMeasure)

  const intersectionObserver = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        const group = entry.target as HTMLElement
        if (entry.isIntersecting) {
          visibleGroups.add(group)
          resizeObserver.observe(group)
        } else {
          visibleGroups.delete(group)
          resizeObserver.unobserve(group)
        }
      }
      scheduleMeasure()
    },
    { root: viewport }
  )

  const reconcile = () => {
    const currentDomGroups = new Set(content.querySelectorAll<HTMLElement>(GROUP_SELECTOR))
    const viewportRect = viewport.getBoundingClientRect()

    for (const group of observedGroups) {
      if (!currentDomGroups.has(group)) {
        intersectionObserver.unobserve(group)
        resizeObserver.unobserve(group)
        observedGroups.delete(group)
        visibleGroups.delete(group)
      }
    }

    for (const group of currentDomGroups) {
      if (!observedGroups.has(group)) {
        intersectionObserver.observe(group)
        observedGroups.add(group)
      }

      const rect = group.getBoundingClientRect()
      if (rect.bottom > viewportRect.top && rect.top < viewportRect.bottom) {
        visibleGroups.add(group)
        resizeObserver.observe(group)
      } else {
        visibleGroups.delete(group)
        resizeObserver.unobserve(group)
      }
    }

    cancelAnimationFrame(frame)
    measureClips()
  }

  resizeObserver.observe(viewport)
  resizeObserver.observe(content)
  viewport.addEventListener('scroll', scheduleMeasure, { passive: true })

  const dispose = () => {
    intersectionObserver.disconnect()
    resizeObserver.disconnect()
    viewport.removeEventListener('scroll', scheduleMeasure)
    cancelAnimationFrame(frame)

    for (const element of clippedElements) {
      element.style.removeProperty(CLIP_PROP)
      element.removeAttribute('data-sticky-prompt-clip')
    }
  }

  return { viewport, content, reconcile, dispose }
}
