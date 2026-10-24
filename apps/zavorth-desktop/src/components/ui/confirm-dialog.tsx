import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'

import { ActionStatus } from '@/components/ui/action-status'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useI18n } from '@/i18n'
import { AlertTriangle } from '@/lib/icons'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => Promise<void> | void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  confirmLabel?: string
  busyLabel?: string
  doneLabel?: string
  cancelLabel?: string
  destructive?: boolean
  dismissOnConfirm?: boolean
  secondaryAction?: ConfirmSecondaryAction
}

interface ConfirmSecondaryAction {
  label: string
  onClick: () => void
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  children,
  confirmLabel,
  busyLabel,
  doneLabel,
  cancelLabel,
  destructive = false,
  dismissOnConfirm = false,
  secondaryAction
}: ConfirmDialogProps) {
  const { t } = useI18n()
  const confirmButtonRef = useRef<HTMLButtonElement>(null)
  const scheduledCloseTimerRef = useRef<null | number>(null)
  const [executionState, setExecutionState] = useState<'done' | 'idle' | 'saving'>('idle')
  const [failureMessage, setFailureMessage] = useState<null | string>(null)

  const isExecutionBusy = executionState === 'saving' || executionState === 'done'
  const resolvedConfirm = confirmLabel ?? t.common.confirm
  const resolvedBusy = busyLabel ?? t.common.loading
  const resolvedDone = doneLabel ?? t.common.done
  const resolvedCancel = cancelLabel ?? t.common.cancel

  useEffect(() => {
    if (open) {
      setExecutionState('idle')
      setFailureMessage(null)
    }
  }, [open])

  useEffect(() => {
    return () => {
      if (scheduledCloseTimerRef.current !== null) {
        window.clearTimeout(scheduledCloseTimerRef.current)
        scheduledCloseTimerRef.current = null
      }
    }
  }, [])

  async function executeConfirmationTask() {
    if (isExecutionBusy) {
      return
    }

    setFailureMessage(null)

    if (dismissOnConfirm) {
      try {
        await onConfirm()
        onClose()
      } catch (err) {
        setFailureMessage(err instanceof Error ? err.message : t.errors.genericFailure)
      }
      return
    }

    setExecutionState('saving')

    try {
      await onConfirm()
      setExecutionState('done')
      scheduledCloseTimerRef.current = window.setTimeout(() => {
        scheduledCloseTimerRef.current = null
        onClose()
      }, 600)
    } catch (err) {
      setExecutionState('idle')
      setFailureMessage(err instanceof Error ? err.message : t.errors.genericFailure)
    }
  }

  return (
    <Dialog onOpenChange={val => !val && !isExecutionBusy && onClose()} open={open}>
      <DialogContent
        className="max-w-md"
        onKeyDown={event => {
          if ((event.key === 'Enter' || event.key === ' ') && !isExecutionBusy) {
            event.preventDefault()
            void executeConfirmationTask()
          }
        }}
        onOpenAutoFocus={event => {
          event.preventDefault()
          confirmButtonRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        {children}
        {failureMessage && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>{failureMessage}</span>
          </div>
        )}

        <DialogFooter>
          <Button disabled={isExecutionBusy} onClick={onClose} type="button" variant="ghost">
            {resolvedCancel}
          </Button>
          {secondaryAction && (
            <Button
              disabled={isExecutionBusy}
              onClick={() => {
                secondaryAction.onClick()
                onClose()
              }}
              type="button"
              variant="secondary"
            >
              {secondaryAction.label}
            </Button>
          )}
          <Button
            disabled={isExecutionBusy}
            onClick={() => void executeConfirmationTask()}
            ref={confirmButtonRef}
            variant={destructive ? 'destructive' : 'default'}
          >
            <ActionStatus
              busy={resolvedBusy}
              done={resolvedDone}
              idle={resolvedConfirm}
              state={executionState}
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
