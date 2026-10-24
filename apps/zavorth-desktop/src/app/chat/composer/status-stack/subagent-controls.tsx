import { useState, type FormEvent, type ReactElement } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'
import { requestForOwnedSession } from '@/store/session-states'

interface SubagentControlsProps {
  sessionId: string
  subagentId: string
  text: string
  setText: (text: string) => void
}

export function SubagentControls({
  sessionId,
  subagentId,
  text,
  setText
}: SubagentControlsProps): ReactElement {
  const { t } = useI18n()
  const agentTranslations = t.agents
  const [isBusy, setIsBusy] = useState(false)
  const [feedbackNotice, setFeedbackNotice] = useState('')
  const [hasError, setHasError] = useState(false)

  const dispatchSubagentCommand = async (action: 'steer' | 'interrupt') => {
    setIsBusy(true)
    setFeedbackNotice('')
    setHasError(false)

    try {
      const response = await requestForOwnedSession<{ found?: boolean; status?: string }>(
        sessionId,
        async () => {
          throw new Error(agentTranslations.requestRejected)
        },
        `subagent.${action}`,
        {
          session_id: sessionId,
          subagent_id: subagentId,
          ...(action === 'steer' ? { text: text.trim() } : {})
        }
      )

      if (action === 'steer' ? response.status !== 'queued' : !response.found) {
        throw new Error(agentTranslations.requestRejected)
      }

      setFeedbackNotice(action === 'steer' ? agentTranslations.steerQueued : agentTranslations.stopRequested)

      if (action === 'steer') {
        setText('')
      }
    } catch {
      setHasError(true)
      setFeedbackNotice(agentTranslations.requestRejected)
    } finally {
      setIsBusy(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (text.trim() && !isBusy) {
      void dispatchSubagentCommand('steer')
    }
  }

  return (
    <form
      className="grid gap-1 pb-3"
      onKeyDown={event => event.stopPropagation()}
      onSubmit={handleSubmit}
    >
      <div className="flex min-w-0 items-center gap-1">
        <Input
          aria-label={agentTranslations.steerPlaceholder}
          disabled={isBusy}
          onChange={event => setText(event.target.value)}
          placeholder={agentTranslations.steerPlaceholder}
          value={text}
        />
        <Button disabled={isBusy || !text.trim()} size="xs" type="submit" variant="secondary">
          {agentTranslations.steer}
        </Button>
        <Button
          disabled={isBusy}
          onClick={() => void dispatchSubagentCommand('interrupt')}
          size="xs"
          type="button"
          variant="text"
        >
          {t.statusStack.stop}
        </Button>
      </div>
      {feedbackNotice && (
        <p className="text-xs text-(--ui-text-secondary)" role={hasError ? 'alert' : 'status'}>
          {feedbackNotice}
        </p>
      )}
    </form>
  )
}
