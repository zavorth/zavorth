import { useStore } from '@nanostores/react'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { useSessionView } from '@/app/chat/session-view'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { $onboardingAnswers, markStepCommitted } from '@/store/onboarding-answers'

export interface CardProps {
  attrs: Record<string, string>
  locked: boolean
}

export function useCardCommit(step: string) {
  const sessionView = useSessionView()
  const activeSessionId = useStore(sessionView.$storedId)
  const targetSurface = sessionView.kind === 'tile' ? `tile:${activeSessionId}` : 'main'
  const isCommitted = useStore($onboardingAnswers).committed.includes(step)

  const commitAction = (summaryText: string): boolean => {
    const isDispatched = requestComposerSubmit(`[setup] ${summaryText}`, {
      displayKind: 'hidden',
      target: targetSurface
    })

    if (isDispatched) {
      markStepCommitted(step)
    }

    return isDispatched
  }

  return { commit: commitAction, done: isCommitted }
}

export function CardFrame({
  children,
  continueLabel = 'Continue',
  disabled = false,
  done: isDone,
  locked = false,
  onContinue
}: {
  children: React.ReactNode
  continueLabel?: string
  disabled?: boolean
  done: boolean
  locked?: boolean
  onContinue: () => void
}) {
  return (
    <div className={cn('my-2 flex flex-col gap-3', locked && 'pointer-events-none opacity-60')}>
      <div className="flex flex-col gap-2">{children}</div>
      {!isDone && (
        <div className="flex items-center justify-end">
          <Button disabled={disabled || locked} onClick={onContinue} size="xs" variant="default">
            {continueLabel}
          </Button>
        </div>
      )}
    </div>
  )
}
