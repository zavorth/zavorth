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

export function ScrollToBottomButton({ sessionId }: { sessionId: string | null }) {
  const { t } = useI18n()
  const surfaceIdentifier = useComposerSurfaceId()
  const targetSessionIdentifier = sessionId ?? surfaceIdentifier
  const { isHistorical } = useTranscriptWindow()

  const isJumpVisible = useStoreSelector($threadJumpButtonVisibleBySession, map =>
    Boolean(targetSessionIdentifier && map[targetSessionIdentifier])
  )

  const unreadMessageCount = useStoreSelector($threadMessagesBelowBySession, map =>
    targetSessionIdentifier ? (map[targetSessionIdentifier] ?? 0) : 0
  )

  const shouldBeVisible = isHistorical || isJumpVisible
  const prefersReducedMotion = useReducedMotion()
  const pendingApprovalRequest = useStore(useMemo(() => sessionApprovalRequest(sessionId), [sessionId]))
  const hasVisibleApproval = Boolean(pendingApprovalRequest)
  const hasEverBeenVisibleRef = useRef(false)

  if (shouldBeVisible) {
    hasEverBeenVisibleRef.current = true
  }

  const animationState = shouldBeVisible
    ? 'in'
    : hasEverBeenVisibleRef.current
      ? 'out'
      : 'idle'

  const formattedCountLabel = unreadMessageCount > 0 ? t.sidebar.messageCount(unreadMessageCount) : ''
  const [labelPrefix, labelSuffix] = formattedCountLabel
    ? formattedCountLabel.split(String(unreadMessageCount))
    : ['', '']

  const buttonTextLabel = hasVisibleApproval
    ? t.assistant.approval.jumpToApproval
    : formattedCountLabel
      ? `${t.assistant.thread.scrollToBottom} · ${formattedCountLabel}`
      : t.assistant.thread.scrollToBottom

  return (
    <button
      aria-hidden={!shouldBeVisible}
      aria-label={buttonTextLabel}
      className={cn(
        'thread-jump-button absolute left-1/2 z-20 flex h-8 items-center gap-1.5 rounded-full border bg-(--composer-fill) px-3 text-xs font-medium backdrop-blur-[0.75rem] [-webkit-backdrop-filter:blur(0.75rem)]',
        hasVisibleApproval
          ? 'border-primary/40 text-primary hover:bg-primary/10'
          : 'border-border/65 text-muted-foreground hover:text-foreground',
        !shouldBeVisible && 'pointer-events-none'
      )}
      data-state={animationState}
      onClick={() => {
        triggerHaptic('selection')
        requestScrollToBottom(targetSessionIdentifier)
      }}
      style={{
        bottom: 'calc(var(--composer-measured-height) + 1rem)'
      }}
      tabIndex={shouldBeVisible ? 0 : -1}
      type="button"
    >
      <Codicon name="arrow-down" size="0.875rem" />
      {hasVisibleApproval || unreadMessageCount <= 0 ? (
        <span>{buttonTextLabel}</span>
      ) : (
        <span aria-hidden className="whitespace-nowrap tabular-nums">
          {labelPrefix}
          {!shouldBeVisible || prefersReducedMotion ? (
            unreadMessageCount
          ) : (
            <AnimatedInt key={sessionId} value={unreadMessageCount} />
          )}
          {labelSuffix}
        </span>
      )}
    </button>
  )
}
