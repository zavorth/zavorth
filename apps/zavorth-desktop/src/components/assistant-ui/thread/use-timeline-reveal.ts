import { type RefObject, useEffect, useRef } from 'react'

import { useSessionView } from '@/app/chat/session-view'

import { EARLIER_TIMELINE_ID, TIMELINE_REVEAL_EVENT, type TimelineRevealRequest } from './timeline-data'
import { useTranscriptWindow } from './transcript-window'

export interface TimelineRevealOptions {
  viewport: RefObject<HTMLElement | null>
  groups: readonly { id: string; weight: number }[]
  hiddenCount: number
  renderBudget: number
  olderAvailable: boolean
  revealBudget: (budget: number) => void
  expandWindow: (beforePrepend?: () => void) => void | Promise<boolean>
  prepare: () => void
  sessionKey?: string | null
}

export function useTimelineReveal(options: TimelineRevealOptions) {
  const sessionView = useSessionView()
  const history = useTranscriptWindow()
  const latestOptionsRef = useRef({ ...options, history })
  latestOptionsRef.current = { ...options, history }

  useEffect(() => {
    const viewport = options.viewport.current
    if (!viewport) {
      return
    }

    let activeController: AbortController | null = null

    const handleRevealEvent = (event: Event) => {
      const request = (event as CustomEvent<TimelineRevealRequest>).detail
      activeController?.abort()
      const controller = new AbortController()
      activeController = controller
      const abortCurrent = () => controller.abort()
      request.signal.addEventListener('abort', abortCurrent, { once: true })

      if (request.signal.aborted) {
        controller.abort()
      }

      window.setTimeout(abortCurrent, 15000)
      const isValid = () => !controller.signal.aborted
      const findNode = (id: string) => viewport.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`)

      void (async () => {
        latestOptionsRef.current.prepare()
        let id = request.id
        const rowId = request.rowId ?? (id.startsWith('history:') ? Number(id.slice(8)) : undefined)
        const loaded =
          rowId === undefined
            ? undefined
            : [...(latestOptionsRef.current.history.currentMessages ?? []), ...sessionView.$messages.get()].find(
                message => message.rowId === rowId
              )
        id = loaded?.id ?? id

        if (findNode(id)) {
          return id
        }

        if (
          rowId !== undefined &&
          !latestOptionsRef.current.groups.some(group => group.id === id) &&
          latestOptionsRef.current.history.revealRow
        ) {
          const target = await latestOptionsRef.current.history.revealRow(rowId, controller.signal)
          if (!target || !isValid()) {
            return false
          }
          id = target
        } else if (id === EARLIER_TIMELINE_ID) {
          const state = latestOptionsRef.current
          if (!state.olderAvailable && !state.hiddenCount) {
            return false
          }
          state.revealBudget(state.renderBudget + 600)
          if (!state.hiddenCount) {
            await state.expandWindow()
          }
        }

        if (!isValid()) {
          return false
        }

        return await new Promise<string | false>(resolve => {
          const first = viewport.querySelector('[data-message-id]')?.getAttribute('data-message-id')

          const finish = (result: string | false) => {
            observer.disconnect()
            controller.signal.removeEventListener('abort', cancelled)
            resolve(result)
          }

          const cancelled = () => finish(false)

          const check = () => {
            if (!isValid()) {
              return finish(false)
            }
            const state = latestOptionsRef.current
            const index =
              id === EARLIER_TIMELINE_ID
                ? Math.max(0, state.hiddenCount - 1)
                : state.groups.findIndex(group => group.id === id)

            if (index >= 0) {
              const budget = state.groups.slice(index).reduce((sum, group) => sum + group.weight, 0) + 1
              if (budget > state.renderBudget) {
                state.revealBudget(budget)
              }
            }

            const node = id === EARLIER_TIMELINE_ID ? viewport.querySelector<HTMLElement>('[data-message-id]') : findNode(id)

            if (node && (id !== EARLIER_TIMELINE_ID || node.dataset.messageId !== first)) {
              latestOptionsRef.current.prepare()
              finish(node.dataset.messageId!)
            }
          }

          const observer = new MutationObserver(check)
          controller.signal.addEventListener('abort', cancelled, { once: true })
          const content = viewport.querySelector('[data-slot="aui_thread-content"]')
          if (content) {
            observer.observe(content, { childList: true, subtree: true })
          }
          check()
        })
      })().then(result => {
        request.complete(result)
      })
    }

    viewport.addEventListener(TIMELINE_REVEAL_EVENT, handleRevealEvent)
    return () => {
      viewport.removeEventListener(TIMELINE_REVEAL_EVENT, handleRevealEvent)
      activeController?.abort()
    }
  }, [options.viewport, sessionView])
}
