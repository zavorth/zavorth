import { useAuiState } from '@assistant-ui/react'
import { useStore } from '@nanostores/react'
import { useState } from 'react'

import { requestComposerSubmit } from '@/app/chat/composer/focus'
import { useSessionView } from '@/app/chat/session-view'
import { answeredAfter } from '@/lib/chat-messages/parts'
import { cn } from '@/lib/utils'

const settledQuestions = new Set<string>()

export interface AskDirectiveProps {
  attrs: Record<string, string>
  streaming: boolean
}

export function AskDirective({ attrs, streaming }: AskDirectiveProps) {
  const sessionView = useSessionView()
  const storedId = useStore(sessionView.$storedId)
  const runtimeId = useStore(sessionView.$runtimeId)
  const currentMessageId = useAuiState(state => state.message.id)
  const rawQuestion = (attrs.question ?? '').trim()
  const questionKey = JSON.stringify([storedId ?? runtimeId, currentMessageId, rawQuestion])
  const submitTarget = sessionView.kind === 'tile' ? `tile:${storedId}` : 'main'

  const availableOptions = (attrs.options ?? '')
    .split('|')
    .map(option => option.trim())
    .filter(Boolean)
    .slice(0, 6)

  const acceptsInput = attrs.input === 'true' || attrs.input === 'yes'
  const [selectedAnswer, setSelectedAnswer] = useState<null | string>(() =>
    settledQuestions.has(questionKey) ? '' : null
  )

  const answeredInComposer = answeredAfter(useStore(sessionView.$messages), currentMessageId)
  const isClosed = selectedAnswer !== null || answeredInComposer

  if (!rawQuestion || (availableOptions.length === 0 && !acceptsInput)) {
    return null
  }

  const handleSelectOption = (chosen: string) => {
    const clean = chosen.trim()
    if (isClosed || streaming || !clean) {
      return
    }

    if (requestComposerSubmit(clean, { target: submitTarget })) {
      settledQuestions.add(questionKey)
      setSelectedAnswer(clean)
    }
  }

  return (
    <div
      className="my-3 flex min-w-0 max-w-full flex-col gap-2 overflow-visible duration-300 animate-in fade-in-0 slide-in-from-bottom-2"
      data-onboarding-card
    >
      <div className="text-[13px] font-medium">{rawQuestion}</div>
      {availableOptions.length > 0 && (
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          {availableOptions.map(option => (
            <button
              className={cn(
                'max-w-full shrink-0 rounded-full border px-3 py-1.5 text-left text-[12px] whitespace-normal wrap-anywhere transition-colors',
                selectedAnswer === option
                  ? 'border-primary bg-primary text-primary-foreground'
                  : isClosed
                    ? 'border-border/60 text-muted-foreground/50'
                    : 'border-border bg-card hover:border-primary/50 hover:bg-primary/10'
              )}
              disabled={isClosed || streaming}
              key={option}
              onClick={() => handleSelectOption(option)}
              type="button"
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
