/**
 * Zavorth Action Status Feedback.
 * Dynamic button label and spinner state orchestrator for async mutations.
 */

import type { ReactNode } from 'react'

import { Check, Loader2 } from '@/lib/icons'

export interface ActionStatusProps {
  state: 'done' | 'idle' | 'saving'
  idle: string
  busy: string
  done: string
  idleIcon?: ReactNode
}

export function ActionStatus({
  state,
  idle,
  busy,
  done,
  idleIcon = null
}: ActionStatusProps): React.JSX.Element {
  let indicatorIcon: ReactNode = idleIcon
  let statusText = idle

  if (state === 'saving') {
    indicatorIcon = <Loader2 className="animate-spin" />
    statusText = busy
  } else if (state === 'done') {
    indicatorIcon = <Check />
    statusText = done
  }

  return (
    <>
      {indicatorIcon}
      {statusText}
    </>
  )
}
