import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { requestForOwnedSession } from '@/store/session-states'

export interface SubagentControlsProps {
  sessionId: string
  subagentId: string
  text: string
  setText: (text: string) => void
}

export type SubagentDirectiveAction = 'steer' | 'interrupt'

export class SubagentExecutionCommander {
  public static async executeDirective(
    sessionId: string,
    subagentId: string,
    action: SubagentDirectiveAction,
    payloadText: string,
    errorMessage: string
  ): Promise<boolean> {
    const response = await requestForOwnedSession<{ found?: boolean; status?: string }>(
      sessionId,
      async () => {
        throw new Error(errorMessage)
      },
      `subagent.${action}`,
      {
        session_id: sessionId,
        subagent_id: subagentId,
        ...(action === 'steer' ? { text: payloadText.trim() } : {})
      }
    )

    if (action === 'steer') {
      return response.status === 'queued'
    }

    return Boolean(response.found)
  }
}

export function SubagentControls({ sessionId, subagentId, text, setText }: SubagentControlsProps) {
  const { t } = useI18n()
  const [isCommandPending, setIsCommandPending] = useState(false)
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [hasCommandFailed, setHasCommandFailed] = useState(false)

  const handleDispatch = async (action: SubagentDirectiveAction) => {
    setIsCommandPending(true)
    setFeedbackMessage('')
    setHasCommandFailed(false)

    try {
      const isSuccessful = await SubagentExecutionCommander.executeDirective(
        sessionId,
        subagentId,
        action,
        text,
        t.agents.requestRejected
      )

      if (!isSuccessful) {
        throw new Error(t.agents.requestRejected)
      }

      setFeedbackMessage(action === 'steer' ? t.agents.steerQueued : t.agents.stopRequested)

      if (action === 'steer') {
        setText('')
      }
    } catch {
      setHasCommandFailed(true)
      setFeedbackMessage(t.agents.requestRejected)
    } finally {
      setIsCommandPending(false)
    }
  }

  return (
    <form
      className="grid gap-1 pb-3"
      onKeyDown={evt => evt.stopPropagation()}
      onSubmit={evt => {
        evt.preventDefault()
        evt.stopPropagation()

        if (text.trim() && !isCommandPending) {
          void handleDispatch('steer')
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-1">
        <Input
          aria-label={t.agents.steerPlaceholder}
          disabled={isCommandPending}
          onChange={evt => setText(evt.target.value)}
          placeholder={t.agents.steerPlaceholder}
          value={text}
        />
        <Button disabled={isCommandPending || !text.trim()} size="xs" type="submit" variant="secondary">
          {t.agents.steer}
        </Button>
        <Button
          disabled={isCommandPending}
          onClick={() => void handleDispatch('interrupt')}
          size="xs"
          type="button"
          variant="text"
        >
          {t.statusStack.stop}
        </Button>
      </div>
      {feedbackMessage && (
        <p className="text-xs text-(--ui-text-secondary)" role={hasCommandFailed ? 'alert' : 'status'}>
          {feedbackMessage}
        </p>
      )}
    </form>
  )
}
