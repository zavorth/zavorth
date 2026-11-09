import { useStore } from '@nanostores/react'
import { useReducedMotion } from 'motion/react'
import { useMemo, useRef } from 'react'

import { useTranscriptWindow } from '@/components/assistant-ui/thread/transcript-window'
import { Codicon } from '@/components/ui/codicon'
import { AnimatedInt } from '@/components/ui/diff-count'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { useStoreSelector } from '@/lib/use-session-slice'
import { cn } from '@/lib/utils'
import { sessionApprovalRequest } from '@/store/prompts'
import {
  $threadJumpButtonVisibleBySession,
  $threadMessagesBelowBySession,
  requestScrollToBottom
} from '@/store/thread-scroll'

import { useComposerSurfaceId } from './composer/scope'

export interface ScrollToBottomButtonProps {
  sessionId: string | null
}

export function ScrollToBottomButton({ sessionId }: ScrollToBottomButtonProps) {
  const { t } = useI18n()
  const activeSurfaceId = useComposerSurfaceId()
  const targetSessionIdentifier = sessionId ?? activeSurfaceId
  const { isHistorical } = useTranscriptWindow()

  const isScrollThresholdReached = useStoreSelector($threadJumpButtonVisibleBySession, visibilityMap =>
    Boolean(targetSessionIdentifier && visibilityMap[targetSessionIdentifier])
  )

  const unreadBelowCount = useStoreSelector($threadMessagesBelowBySession, countMap =>
    targetSessionIdentifier ? (countMap[targetSessionIdentifier] ?? 0) : 0
  )

  const isVisible = isHistorical || isScrollThresholdReached
  const prefersReducedMotion = useReducedMotion()
  const activeApprovalPrompt = useStore(useMemo(() => sessionApprovalRequest(sessionId), [sessionId]))
  const isApprovalPending = Boolean(activeApprovalPrompt)
  const hasEverBeenPresentedRef = useRef(false)

  if (isVisible) {
    hasEverBeenPresentedRef.current = true
  }

  const animationState = isVisible ? 'in' : hasEverBeenPresentedRef.current ? 'out' : 'idle'
  const formattedCountPhrase = unreadBelowCount > 0 ? t.sidebar.messageCount(unreadBelowCount) : ''
  const [leadingSegment, trailingSegment] = formattedCountPhrase
    ? formattedCountPhrase.split(String(unreadBelowCount))
    : ['', '']

  const accessibleLabel = isApprovalPending
    ? t.assistant.approval.jumpToApproval
    : formattedCountPhrase
      ? `${t.assistant.thread.scrollToBottom} · ${formattedCountPhrase}`
      : t.assistant.thread.scrollToBottom

  const handleScrollInteraction = () => {
    triggerHaptic('selection')
    requestScrollToBottom(targetSessionIdentifier)
  }

  return (
    <button
      aria-hidden={!isVisible}
      aria-label={accessibleLabel}
      className={cn(
        'thread-jump-button absolute left-1/2 z-20 flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all',
        'backdrop-blur-xl bg-background/85 shadow-lg',
        isApprovalPending
          ? 'border-primary/50 text-primary hover:bg-primary/10 shadow-primary/10'
          : 'border-white/10 text-muted-foreground hover:text-foreground hover:border-white/20',
        !isVisible && 'pointer-events-none'
      )}
      data-state={animationState}
      onClick={handleScrollInteraction}
      style={{
        bottom: 'calc(var(--composer-measured-height) + 1rem)'
      }}
      tabIndex={isVisible ? 0 : -1}
      type="button"
    >
      <Codicon name="arrow-down" size="0.875rem" />
      {isApprovalPending || unreadBelowCount <= 0 ? (
        <span>{accessibleLabel}</span>
      ) : (
        <span aria-hidden className="whitespace-nowrap tabular-nums">
          {leadingSegment}
          {!isVisible || prefersReducedMotion ? (
            unreadBelowCount
          ) : (
            <AnimatedInt key={sessionId} value={unreadBelowCount} />
          )}
          {trailingSegment}
        </span>
      )}
    </button>
  )
}
