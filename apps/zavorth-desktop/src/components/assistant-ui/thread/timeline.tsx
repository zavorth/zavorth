import { useAui, useAuiState } from '@assistant-ui/react'
import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { usePaneVisible } from '@/components/pane-shell/pane-visibility'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { useStoreSelector } from '@/lib/use-session-slice'

import { messageContentText } from './content'
import {
  deriveTimelineEntries,
  EARLIER_TIMELINE_ID,
  sameTimelineEntries,
  TIMELINE_REVEAL_EVENT,
  type TimelineEntry,
  type TimelineRevealRequest,
  type TimelineSourceMessage
} from './timeline-data'
import { TimelineRail } from './timeline-rail'
import { useTranscriptWindow } from './transcript-window'
import { useTimelineHistory } from './use-timeline-history'

const VIEWPORT_SELECTOR = '[data-slot="aui_thread-viewport"]'

export const ownViewport = (root: HTMLElement | null): HTMLElement | null =>
  (root?.closest('[data-session-anchor]') ?? document).querySelector<HTMLElement>(VIEWPORT_SELECTOR)

export const ThreadTimeline: FC = () => (usePaneVisible() ? <ActiveThreadTimeline /> : null)

const ActiveThreadTimeline: FC = () => {
  const sessionView = useSessionView()
  const { t } = useI18n()
  const transcriptHistory = useTranscriptWindow()
  const historyIndex = useTimelineHistory()
  const { entries: indexedEntries, complete: indexComplete, failed: indexFailed, loadMore } = historyIndex
  const auiRuntime = useAui()
  const auiRef = useRef(auiRuntime)
  auiRef.current = auiRuntime

  const storeUserIds = useStoreSelector(sessionView.$messages, messages =>
    messages
      .filter(m => m.role === 'user')
      .map(m => m.id)
      .join('\n')
  )

  const runtimeUserIds = useAuiState(s =>
    s.thread.messages
      .filter(m => m.role === 'user')
      .map(m => m.id)
      .join('\n')
  )

  const previousEntriesRef = useRef<TimelineEntry[]>([])

  const derivedEntries = useMemo(() => {
    const all = sessionView.$messages.get()

    const rows: TimelineSourceMessage[] = all.length
      ? all
          .filter(m => m.role === 'user')
          .map(m => ({ id: m.id, rowId: m.rowId, role: m.role, text: messageContentText(m.parts) }))
      : auiRef.current
          .thread()
          .getState()
          .messages.filter(m => m.role === 'user')
          .map(m => ({ id: m.id, role: m.role, text: messageContentText(m.content) }))

    const next = deriveTimelineEntries(rows)

    if (sameTimelineEntries(previousEntriesRef.current, next)) {
      return previousEntriesRef.current
    }

    previousEntriesRef.current = next
    return next
  }, [storeUserIds, runtimeUserIds, sessionView])

  const railEntries = useMemo(() => {
    const indexed = indexedEntries ?? []
    const selected = transcriptHistory.isHistorical
      ? deriveTimelineEntries(
          (transcriptHistory.currentMessages ?? []).map(message => ({
            id: message.id,
            rowId: message.rowId,
            role: message.role,
            text: messageContentText(message.parts)
          }))
        )
      : []

    const loaded = new Map(
      [...derivedEntries, ...selected]
        .filter(entry => entry.rowId !== undefined)
        .map(entry => [entry.rowId, entry])
    )
    const seen = new Set(indexed.map(entry => entry.rowId))

    const merged = [
      ...indexed.map(entry => loaded.get(entry.rowId) ?? entry),
      ...derivedEntries.filter(entry => entry.rowId === undefined || !seen.has(entry.rowId))
    ]

    return (transcriptHistory.olderAvailable || indexedEntries) && !indexComplete
      ? [{ id: EARLIER_TIMELINE_ID, preview: t.assistant.thread.showEarlier }, ...merged]
      : merged
  }, [
    derivedEntries,
    indexedEntries,
    indexComplete,
    transcriptHistory.olderAvailable,
    transcriptHistory.currentMessages,
    transcriptHistory.isHistorical,
    t.assistant.thread.showEarlier
  ])

  const rootRef = useRef<HTMLDivElement>(null)
  const jumpFrameRef = useRef(0)
  const pendingAbortControllerRef = useRef<AbortController | null>(null)
  const [activeEntryIndex, setActiveEntryIndex] = useState(0)
  const [activeLoadingId, setActiveLoadingId] = useState<string | null>(null)

  const cancelPendingJump = useCallback(() => {
    pendingAbortControllerRef.current?.abort()
    pendingAbortControllerRef.current = null
    cancelAnimationFrame(jumpFrameRef.current)
    setActiveLoadingId(null)
  }, [])

  useEffect(() => cancelPendingJump, [cancelPendingJump, sessionView])

  const jumpToMessage = useCallback(
    async (id: string) => {
      cancelPendingJump()

      if (id === EARLIER_TIMELINE_ID && indexedEntries && !indexComplete && !indexFailed) {
        await loadMore()
        return
      }

      const viewport = ownViewport(rootRef.current)
      if (!viewport) {
        return
      }

      const controller = new AbortController()
      pendingAbortControllerRef.current = controller
      setActiveLoadingId(id)
      triggerHaptic('selection')

      try {
        const revealed = await new Promise<string | false>(resolve => {
          let settled = false

          const finish = (value: string | false) => {
            if (settled) {
              return
            }
            settled = true
            clearTimeout(timeout)
            resolve(value)
          }

          const timeout = window.setTimeout(() => finish(false), 15000)
          controller.signal.addEventListener('abort', () => finish(false), { once: true })
          const detail: TimelineRevealRequest = {
            id,
            rowId: railEntries.find(entry => entry.id === id)?.rowId,
            signal: controller.signal,
            complete: finish
          }
          viewport.dispatchEvent(new CustomEvent(TIMELINE_REVEAL_EVENT, { detail }))
        })

        if (!revealed || controller.signal.aborted) {
          return
        }

        const node = viewport.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(revealed)}"]`)
        if (!node) {
          return
        }

        const start = viewport.scrollTop
        const turn = node.closest<HTMLElement>('[data-slot="aui_turn-pair"]') ?? node
        const destination = Math.max(0, start + turn.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 8)
        const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170
        const began = performance.now()

        const step = (now: number) => {
          if (controller.signal.aborted) {
            return
          }

          const progress = duration ? Math.min(1, (now - began) / duration) : 1
          viewport.scrollTop = start + (destination - start) * (1 - (1 - progress) ** 3)

          if (progress < 1) {
            jumpFrameRef.current = requestAnimationFrame(step)
          }
        }

        jumpFrameRef.current = requestAnimationFrame(step)
      } finally {
        if (pendingAbortControllerRef.current === controller) {
          setActiveLoadingId(null)
        }
      }
    },
    [cancelPendingJump, indexedEntries, indexComplete, indexFailed, loadMore, railEntries]
  )

  useEffect(() => {
    const viewport = ownViewport(rootRef.current)
    if (!viewport) {
      return
    }

    let frame = 0
    const indexes = new Map(railEntries.map((entry, index) => [entry.id, index]))

    const computeActive = () => {
      frame = 0

      if (viewport.dataset.following === 'true' && !transcriptHistory.isHistorical) {
        setActiveEntryIndex(Math.max(0, railEntries.length - 1))
        return
      }

      const top = viewport.getBoundingClientRect().top
      let first = -1
      let active = -1

      for (const node of viewport.querySelectorAll<HTMLElement>('[data-message-id]')) {
        const index = indexes.get(node.dataset.messageId!)
        if (index === undefined) {
          continue
        }

        if (first === -1) {
          first = index
        }

        const turn = node.closest<HTMLElement>('[data-slot="aui_turn-pair"]') ?? node
        if (turn.getBoundingClientRect().top - top <= 8) {
          active = index
        }
      }

      setActiveEntryIndex(active === -1 ? Math.max(0, first) : active)
    }

    const scheduleCompute = () => {
      if (!frame) {
        frame = requestAnimationFrame(computeActive)
      }
    }

    const observer = new MutationObserver(scheduleCompute)
    const content = viewport.querySelector('[data-slot="aui_thread-content"]')

    if (content) {
      observer.observe(content, { childList: true })
    }

    viewport.addEventListener('scroll', scheduleCompute, { passive: true })
    viewport.addEventListener('wheel', cancelPendingJump, { passive: true })
    scheduleCompute()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      viewport.removeEventListener('scroll', scheduleCompute)
      viewport.removeEventListener('wheel', cancelPendingJump)
    }
  }, [cancelPendingJump, railEntries, transcriptHistory.isHistorical])

  if (!railEntries.length) {
    return null
  }

  return (
    <div
      aria-label="Conversation timeline"
      data-slot="thread-timeline"
      data-suppress-pane-reveal=""
      ref={rootRef}
      role="navigation"
      style={{
        position: 'absolute',
        right: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        zIndex: 40,
        pointerEvents: 'auto',
        height: `min(${railEntries.length * 0.4375}rem, 50%)`
      }}
    >
      <TimelineRail
        activeIndex={activeEntryIndex}
        entries={railEntries}
        loadingId={activeLoadingId}
        onJump={id => void jumpToMessage(id)}
      />
    </div>
  )
}
