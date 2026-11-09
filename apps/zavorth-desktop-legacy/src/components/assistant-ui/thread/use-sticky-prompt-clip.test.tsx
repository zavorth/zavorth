import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useStickyPromptClip } from './use-sticky-prompt-clip'

const mockDomRect = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('clips only visible covered siblings, follows resize, and releases styles and observers on hide', () => {
  const viewport = window.document.createElement('div')
  const content = window.document.createElement('div')
  viewport.append(content)
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(mockDomRect(0, 500))

  const createMessageGroup = () => {
    const group = window.document.createElement('div')
    group.dataset.slot = 'aui_message-group'
    const editor = window.document.createElement('div')
    editor.style.display = 'contents'
    const prompt = window.document.createElement('div')
    prompt.dataset.slot = 'aui_user-message-root'
    prompt.style.top = '5px'
    const attachments = window.document.createElement('div')
    const reply = window.document.createElement('div')
    group.append(editor, reply)
    editor.append(prompt, attachments)
    content.append(group)

    return {
      group,
      prompt,
      attachments,
      reply,
      promptRect: vi.spyOn(prompt, 'getBoundingClientRect').mockReturnValue(mockDomRect(5, 60)),
      attachmentRect: vi.spyOn(attachments, 'getBoundingClientRect').mockReturnValue(mockDomRect(-50, 40)),
      replyRect: vi.spyOn(reply, 'getBoundingClientRect').mockReturnValue(mockDomRect(-10, 900))
    }
  }

  const visible = createMessageGroup()
  const skipped = createMessageGroup()
  vi.spyOn(visible.group, 'getBoundingClientRect').mockReturnValue(mockDomRect(0, 900))
  vi.spyOn(skipped.group, 'getBoundingClientRect').mockReturnValue(mockDomRect(900, 900))

  let intersectionCallback: IntersectionObserverCallback
  let resizeCallback: ResizeObserverCallback
  let animationFrameCallback: FrameRequestCallback | undefined
  const disconnectSpy = vi.fn()
  const observeSpy = vi.fn()

  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersectionCallback = callback
      }
      observe = observeSpy
      disconnect = disconnectSpy
    }
  )

  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback
      }
      observe() {}
      unobserve() {}
      disconnect = disconnectSpy
    }
  )

  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    animationFrameCallback = callback
    return 1
  })

  vi.stubGlobal('cancelAnimationFrame', () => {
    animationFrameCallback = undefined
  })

  const flush = () =>
    act(() => {
      const active = animationFrameCallback
      animationFrameCallback = undefined
      active?.(0)
    })

  const hookOptions = {
    scrollRef: { current: viewport },
    contentRef: { current: content },
    paneVisible: true,
    rows: 'initial'
  }

  const { rerender } = renderHook(props => useStickyPromptClip(props), { initialProps: hookOptions })
  expect(observeSpy).toHaveBeenCalledWith(skipped.group)

  act(() =>
    intersectionCallback(
      [
        {
          target: visible.group,
          isIntersecting: true,
          intersectionRatio: 1,
          boundingClientRect: mockDomRect(0, 900),
          intersectionRect: mockDomRect(0, 500),
          rootBounds: mockDomRect(0, 500),
          time: 0
        } as unknown as IntersectionObserverEntry
      ],
      {} as IntersectionObserver
    )
  )

  flush()
  expect(visible.reply.style.getPropertyValue('--sticky-prompt-clip')).toBe('75px')
  expect(visible.attachments.style.getPropertyValue('--sticky-prompt-clip')).toBe('40px')
  expect(visible.prompt.hasAttribute('data-sticky-prompt-clip')).toBe(false)
  expect(skipped.promptRect).not.toHaveBeenCalled()
  expect(skipped.replyRect).not.toHaveBeenCalled()

  rerender({ ...hookOptions, rows: 'appended' })
  expect(visible.reply.style.getPropertyValue('--sticky-prompt-clip')).toBe('75px')
  expect(disconnectSpy).not.toHaveBeenCalled()

  visible.promptRect.mockReturnValue(mockDomRect(5, 120))
  act(() => resizeCallback([], {} as ResizeObserver))
  flush()
  expect(visible.reply.style.getPropertyValue('--sticky-prompt-clip')).toBe('135px')

  visible.promptRect.mockReturnValue(mockDomRect(80, 120))
  act(() => viewport.dispatchEvent(new Event('scroll')))
  flush()
  expect(visible.reply.hasAttribute('data-sticky-prompt-clip')).toBe(false)
  expect(visible.attachments.hasAttribute('data-sticky-prompt-clip')).toBe(false)

  visible.promptRect.mockReturnValue(mockDomRect(5, 120))
  act(() => viewport.dispatchEvent(new Event('scroll')))
  flush()
  expect(visible.reply.hasAttribute('data-sticky-prompt-clip')).toBe(true)
  rerender({ ...hookOptions, paneVisible: false })
  expect(visible.reply.style.getPropertyValue('--sticky-prompt-clip')).toBe('')
  expect(disconnectSpy).toHaveBeenCalledTimes(2)
})
