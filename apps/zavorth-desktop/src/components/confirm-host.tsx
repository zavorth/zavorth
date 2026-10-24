import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { $confirmRequest, type PendingConfirm, runConfirm, settleConfirm } from '@/store/confirm'

export function ConfirmHost() {
  const currentRequest = useStore($confirmRequest)
  const [cachedPrompt, setCachedPrompt] = useState<null | PendingConfirm>(currentRequest)

  useEffect(() => {
    if (currentRequest) {
      setCachedPrompt(currentRequest)
    }
  }, [currentRequest])

  if (!cachedPrompt) {
    return null
  }

  return (
    <ConfirmDialog
      busyLabel={cachedPrompt.busyLabel}
      cancelLabel={cachedPrompt.cancelLabel}
      confirmLabel={cachedPrompt.confirmLabel}
      description={cachedPrompt.description}
      destructive={cachedPrompt.destructive}
      dismissOnConfirm={!cachedPrompt.onConfirm}
      doneLabel={cachedPrompt.doneLabel}
      key={cachedPrompt.id}
      onClose={() => settleConfirm(cachedPrompt.phase === 'done', cachedPrompt)}
      onConfirm={() => runConfirm(cachedPrompt)}
      open={currentRequest !== null}
      title={cachedPrompt.title}
    >
      {cachedPrompt.details && (
        <dl className="space-y-3 text-xs">
          {cachedPrompt.details.map(({ label, value }) => (
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3" key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="m-0 whitespace-pre-wrap break-words text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </ConfirmDialog>
  )
}
