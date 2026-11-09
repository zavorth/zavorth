import type { ReactNode } from 'react'

import { Check, Loader2 } from '@/lib/icons'

export function ActionStatus({
  busy,
  done,
  idle,
  idleIcon = null,
  state
}: {
  busy: string
  done: string
  idle: string
  idleIcon?: ReactNode
  state: 'done' | 'idle' | 'saving'
}) {
  return (
    <>
      {state === 'saving' ? (
        <Loader2 className="animate-spin" />
      ) : state === 'done' ? (
        <Check />
      ) : (
        idleIcon
      )}
      {state === 'saving' ? busy : state === 'done' ? done : idle}
    </>
  )
}
