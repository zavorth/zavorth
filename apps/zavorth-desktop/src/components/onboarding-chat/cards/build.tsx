import { useAuiState } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { useEffect, useMemo } from 'react'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { useSessionView } from '@/app/chat/session-view'
import { quarantineHandoffReceipt } from '@/app/contrib/handoff-receipt'
import { resolveSessionOwner } from '@/app/session/hooks/use-session-actions/utils'
import type { CardProps } from '@/components/onboarding-chat/cards/frame'
import { Chip } from '@/components/onboarding-chat/chip'
import {
  $handoffError,
  $setupHandoff,
  firstTaskTitle,
  guideHandoffReceiptKey,
  parseHandoffPlan,
  readGuideHandoffReceipt,
  requestSetupHandoff,
  retrySetupHandoff,
  SETUP_PROFILE
} from '@/components/onboarding-chat/setup-profile'
import { Button } from '@/components/ui/button'
import { answeredAfter } from '@/lib/chat-messages/parts'
import { segmentTranscriptDirectives } from '@/lib/transcript-directives'
import { cn } from '@/lib/utils'
import { $onboardingAnswers, markStepCommitted } from '@/store/onboarding-answers'
import { assertSessionOwnerResolved } from '@/store/session-owner-resolution'
import { isSessionOwnerRoute } from '@/store/session-request-router'

const FALLBACK_SELECTION_PROMPT = "Let's figure it out together"

export function FirstBuildCard({ attrs, locked }: CardProps) {
  const sessionView = useSessionView()
  const activeSessionId = useStore(sessionView.$storedId)
  const targetSurface = sessionView.kind === 'tile' ? `tile:${activeSessionId}` : 'main'
  const activeMessageId = useAuiState(state => state.message.id)

  const isAnsweredByComposer = answeredAfter(useStore(sessionView.$messages), activeMessageId)

  const committedStep =
    useStore($onboardingAnswers)
      .committed.find(step => step.startsWith('first:'))
      ?.slice(6) ?? null

  const activeSelection = committedStep ?? (isAnsweredByComposer ? '' : null)

  const uniqueCandidates = new Set<string>()

  const candidateOptions = (attrs.options ?? '')
    .split('|')
    .map(opt => opt.trim().replace(/\s+/g, ' '))
    .filter(opt => {
      const lower = opt.toLowerCase()

      if (opt.length === 0 || opt.length > 60 || uniqueCandidates.has(lower)) {
        return false
      }

      uniqueCandidates.add(lower)
      return true
    })
    .slice(0, 4)

  const finalOptionsList = candidateOptions.length < 2 ? [FALLBACK_SELECTION_PROMPT] : candidateOptions

  const handleSelectOption = (chosenOption: string) => {
    if (activeSelection !== null || locked) {
      return
    }

    if (requestComposerSubmit(chosenOption, { target: targetSurface })) {
      markStepCommitted(`first:${chosenOption}`)
    }
  }

  return (
    <div className="my-3 grid min-w-0 max-w-md gap-4" data-onboarding-card inert={locked || undefined}>
      <div className="flex min-w-0 max-w-full flex-wrap gap-2">
        {finalOptionsList.map(optionText => (
          <Chip
            key={optionText}
            label={optionText}
            on={activeSelection === optionText}
            onToggle={() => handleSelectOption(optionText)}
            variant="pill"
          />
        ))}
      </div>
    </div>
  )
}

export function HandoffCard({ attrs, locked }: CardProps) {
  const sessionView = useSessionView()
  const activeStoredId = useStore(sessionView.$storedId)
  const activeRuntimeId = useStore(sessionView.$runtimeId)
  const taskTitle = (attrs.task ?? '').trim().slice(0, 60)
  const taskBrief = (attrs.brief ?? '').trim().slice(0, 240)
  const handoffPlan = parseHandoffPlan(attrs.plan)
  const handoffState = useStore($setupHandoff)

  const receiptStatus = useMemo(() => {
    try {
      return {
        completed: Boolean(activeStoredId && readGuideHandoffReceipt(activeStoredId).receipt?.status === 'accepted'),
        error: null
      }
    } catch (err) {
      return { completed: false, error: String(err) }
    }
  }, [activeStoredId, handoffState?.phase])

  const errorMessage = useStore($handoffError) ?? receiptStatus.error
  const isReceiptCompleted = receiptStatus.completed

  useEffect(() => {
    if (
      !taskTitle ||
      !taskBrief ||
      locked ||
      !activeStoredId ||
      !activeRuntimeId ||
      $setupHandoff.get() ||
      isReceiptCompleted
    ) {
      return
    }

    let isDisposed = false
    void resolveSessionOwner(activeStoredId)
      .then(owner => {
        assertSessionOwnerResolved(owner, { method: 'onboarding.handoff', sessionId: activeStoredId })

        if (!isDisposed) {
          requestSetupHandoff(taskTitle, taskBrief, handoffPlan, {
            connectionId: isSessionOwnerRoute(owner) ? owner.connectionId : null,
            profile: isSessionOwnerRoute(owner) ? owner.profile : owner || SETUP_PROFILE,
            runtimeId: activeRuntimeId,
            storedId: activeStoredId
          })
        }
      })
      .catch(err => {
        if (!isDisposed) {
          $handoffError.set(String(err))
          $setupHandoff.set({ brief: taskBrief, phase: 'error', plan: handoffPlan, task: taskTitle })
        }
      })

    return () => {
      isDisposed = true
    }
  }, [taskBrief, locked, handoffPlan, taskTitle, activeStoredId, activeRuntimeId, isReceiptCompleted])

  if (!taskTitle || !taskBrief) {
    return null
  }

  const isFinished = handoffState?.phase === 'done' || (handoffState === null && isReceiptCompleted)
  const hasFailed = handoffState?.phase === 'error' || errorMessage !== null
  const displayTitle = handoffState?.sessionTitle ?? firstTaskTitle(taskTitle)

  const handleRetryHandoff = async () => {
    if (handoffState?.phase !== 'error') {
      return
    }

    try {
      if (receiptStatus.error && activeStoredId) {
        quarantineHandoffReceipt(guideHandoffReceiptKey(activeStoredId))
      }

      if (!handoffState.guide && activeStoredId && activeRuntimeId) {
        const ownerRecord = await resolveSessionOwner(activeStoredId)
        assertSessionOwnerResolved(ownerRecord, { method: 'onboarding.handoff', sessionId: activeStoredId })
        $setupHandoff.set({
          ...handoffState,
          guide: {
            connectionId: isSessionOwnerRoute(ownerRecord) ? ownerRecord.connectionId : null,
            profile: isSessionOwnerRoute(ownerRecord) ? ownerRecord.profile : ownerRecord || SETUP_PROFILE,
            runtimeId: activeRuntimeId,
            storedId: activeStoredId
          }
        })
      }

      retrySetupHandoff()
    } catch (err) {
      $handoffError.set(String(err))
    }
  }

  return (
    <div className="my-3 flex max-w-md items-center gap-2 text-sm" data-onboarding-card>
      <StatusDot live={!isFinished && !hasFailed} />
      <span className="text-(--ui-text-secondary)">
        {hasFailed
          ? (errorMessage ?? 'The first build could not be started. Retry to check its session.')
          : isFinished
            ? `${displayTitle} was started — find it in your sessions`
            : `Opening ${displayTitle}\u2026`}
      </span>
      {handoffState?.phase === 'error' && (
        <Button disabled={locked} onClick={() => void handleRetryHandoff()} size="sm" variant="text">
          Retry first build
        </Button>
      )}
    </div>
  )
}

export function ProgressCard({ attrs, locked }: CardProps) {
  const sessionView = useSessionView()
  const currentMessages = useStore(sessionView.$messages)
  const currentMessageId = useAuiState(state => state.message.id)
  const cardTitle = (attrs.title ?? '').trim() || 'Working on it'

  const messageIndex = currentMessages.findIndex(m => m.id === currentMessageId)
  const precedingMessages = messageIndex < 0 ? [] : currentMessages.slice(0, messageIndex)

  const aggregatedSteps = precedingMessages.flatMap(msg => {
    const rawDirectives = msg.parts.flatMap(p =>
      p.type === 'text' ? (segmentTranscriptDirectives(p.text) ?? []) : []
    )

    const latestDirective = rawDirectives
      .filter(
        seg =>
          seg.kind === 'directive' &&
          seg.directive.name === 'onboarding' &&
          seg.directive.attrs.step === 'progress'
      )
      .at(-1)

    return latestDirective?.kind === 'directive'
      ? [{ id: msg.id, title: latestDirective.directive.attrs.title?.trim() || 'Working on it' }]
      : []
  })

  return (
    <div className="my-3 grid max-w-md gap-1.5" data-onboarding-card>
      {[...aggregatedSteps, { id: currentMessageId, title: cardTitle }].map(stepItem => {
        const isCurrentStep = stepItem.id === currentMessageId

        return (
          <div className="flex items-center gap-2 text-sm" key={stepItem.id}>
            <StatusDot live={isCurrentStep && locked} muted={!isCurrentStep} />
            <span className={isCurrentStep ? 'text-(--ui-text-secondary)' : 'text-(--ui-text-quaternary)'}>
              {isCurrentStep && locked ? `${stepItem.title}…` : stepItem.title}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function StatusDot({ live, muted = !live }: { live: boolean; muted?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-1.5 shrink-0 rounded-full',
        muted ? 'bg-(--ui-text-quaternary)' : 'bg-(--ui-accent)',
        live && 'animate-pulse'
      )}
    />
  )
}
