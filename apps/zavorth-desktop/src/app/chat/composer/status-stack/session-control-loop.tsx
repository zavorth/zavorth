import { memo, useCallback, useState, type ReactElement } from 'react'

import { StatusControlRow } from '@/components/chat/status-control-row'
import { StatusSection } from '@/components/chat/status-section'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'
import {
  runSessionControlAction,
  type SessionControlAction,
  type SessionControlActionArgs,
  type SessionControlLoop
} from '@/store/session-control'

import { type ConfirmState, formatApproximateTime, formatInterval } from './session-control-utils'

interface LoopSectionProps {
  loop: SessionControlLoop
  sessionId: string
  pendingAction: SessionControlAction | null
  onFeedback: (error: string | null, success: string | null) => void
}

export const SessionControlLoopSection = memo(function SessionControlLoopSection({
  loop,
  sessionId,
  pendingAction,
  onFeedback
}: LoopSectionProps): ReactElement {
  const { t } = useI18n()
  const ctrlTranslations = t.statusStack.control

  const [confirmPrompt, setConfirmPrompt] = useState<ConfirmState | null>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const isOperationBusy = Boolean(pendingAction)

  const loopToneClass =
    loop.status === 'done'
      ? 'text-muted-foreground/70'
      : loop.status === 'paused' || loop.deferred_by_goal
        ? 'text-amber-500'
        : 'text-emerald-500'

  const executeControlAction = useCallback(
    async (action: SessionControlAction, args?: SessionControlActionArgs): Promise<boolean> => {
      onFeedback(null, null)
      try {
        await runSessionControlAction(sessionId, action, args)
        onFeedback(null, ctrlTranslations.actionSucceeded)
        return true
      } catch (err) {
        const failureDetails = err instanceof Error ? err.message : String(err)
        onFeedback(ctrlTranslations.actionFailed(failureDetails), null)
        return false
      }
    },
    [sessionId, onFeedback, ctrlTranslations]
  )

  const stateDescriptor = loop.deferred_by_goal
    ? ctrlTranslations.loopDeferred
    : loop.status === 'paused'
      ? ctrlTranslations.loopPaused
      : loop.status === 'done'
        ? ctrlTranslations.loopFinished
        : loop.awaiting_response
          ? `${ctrlTranslations.loopActive} · ${ctrlTranslations.loopAwaitingResponse}`
          : ctrlTranslations.loopActive

  const cycleCountDescriptor =
    loop.times > 0
      ? ctrlTranslations.loopRunCount(loop.ticks_fired, loop.times)
      : ctrlTranslations.loopRuns(loop.ticks_fired)

  const nextCycleDescriptor =
    loop.status === 'active' && !loop.deferred_by_goal && loop.next_due_at
      ? ` · ${ctrlTranslations.loopNext(formatApproximateTime(loop.next_due_at))}`
      : ''

  const compositeHeaderLabel = `${stateDescriptor} · ${cycleCountDescriptor}${nextCycleDescriptor}`

  const requestLoopTermination = () => {
    if (loop.status === 'done') {
      void executeControlAction('loop.stop')
      return
    }

    setConfirmPrompt({
      title: ctrlTranslations.stopLoopConfirmTitle,
      description: ctrlTranslations.stopLoopConfirmBody,
      destructive: true,
      confirmLabel: ctrlTranslations.stopLoop,
      onConfirm: async () => {
        await executeControlAction('loop.stop')
      }
    })
  }

  const renderActionItems = (isContextMenu = false) => {
    const MenuItemComponent = isContextMenu ? ContextMenuItem : DropdownMenuItem
    const SeparatorComponent = isContextMenu ? ContextMenuSeparator : DropdownMenuSeparator

    return (
      <>
        {loop.status === 'active' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void executeControlAction('loop.pause')}>
            <Codicon name="debug-pause" size="0.8rem" />
            <span>{ctrlTranslations.pauseLoop}</span>
          </MenuItemComponent>
        )}
        {loop.status === 'paused' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void executeControlAction('loop.resume')}>
            <Codicon name="play" size="0.8rem" />
            <span>{ctrlTranslations.resumeLoop}</span>
          </MenuItemComponent>
        )}
        {loop.status !== 'done' && <SeparatorComponent />}
        {loop.status === 'done' ? (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void executeControlAction('loop.stop')}>
            <Codicon name="close" size="0.8rem" />
            <span>{ctrlTranslations.dismissLoop}</span>
          </MenuItemComponent>
        ) : (
          <MenuItemComponent disabled={isOperationBusy} onSelect={requestLoopTermination} variant="destructive">
            <Codicon name="stop-circle" size="0.8rem" />
            <span>{ctrlTranslations.stopLoop}</span>
          </MenuItemComponent>
        )}
      </>
    )
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-slot="session-control-loop">
            <StatusSection
              accessory={
                <DropdownMenu onOpenChange={setIsMenuOpen} open={isMenuOpen}>
                  <span className="inline-flex">
                    <DropdownMenuTrigger asChild>
                      <Button
                        aria-haspopup="menu"
                        aria-label={ctrlTranslations.loopActions}
                        className="size-6 rounded-md text-muted-foreground/70 hover:text-foreground/90"
                        disabled={isOperationBusy}
                        onClick={event => {
                          if (event.detail === 0) {
                            setIsMenuOpen(true)
                          }
                        }}
                        onKeyDown={event => {
                          if (event.key === 'F10' && event.shiftKey) {
                            event.preventDefault()
                            setIsMenuOpen(true)
                          }
                        }}
                        size="icon-xs"
                        type="button"
                        variant="ghost"
                      >
                        <Codicon name="ellipsis" size="0.8rem" />
                      </Button>
                    </DropdownMenuTrigger>
                  </span>
                  <DropdownMenuContent align="end" className="w-40">
                    {renderActionItems(false)}
                  </DropdownMenuContent>
                </DropdownMenu>
              }
              defaultCollapsed={true}
              icon={<Codicon className={loopToneClass} name="sync" size="0.8rem" />}
              label={compositeHeaderLabel}
            >
              <div>
                <StatusControlRow className="text-[0.73rem] leading-4 text-foreground/92 break-words" icon="comment">
                  {loop.prompt}
                </StatusControlRow>
                <StatusControlRow icon="clock">
                  <span>
                    {ctrlTranslations.loopCadenceLabel}:{' '}
                    {loop.mode === 'self_paced' ? ctrlTranslations.loopSelfPaced : formatInterval(loop.interval_seconds, t)}
                  </span>
                </StatusControlRow>
                {loop.until && (
                  <StatusControlRow icon="flag">
                    <span>
                      {ctrlTranslations.loopUntilLabel}: {loop.until}
                    </span>
                  </StatusControlRow>
                )}
                {loop.deferred_by_goal && (
                  <StatusControlRow>{ctrlTranslations.loopDeferredNotice}</StatusControlRow>
                )}
                {loop.awaiting_response && (
                  <StatusControlRow>{ctrlTranslations.loopAwaitingResponse}</StatusControlRow>
                )}
                {loop.paused_reason && (
                  <StatusControlRow>{loop.paused_reason}</StatusControlRow>
                )}
                {loop.last_stop_reason && (
                  <StatusControlRow>{loop.last_stop_reason}</StatusControlRow>
                )}
              </div>
            </StatusSection>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-40">{renderActionItems(true)}</ContextMenuContent>
      </ContextMenu>

      {confirmPrompt && (
        <ConfirmDialog
          cancelLabel={t.common.cancel}
          confirmLabel={confirmPrompt.confirmLabel}
          description={confirmPrompt.description}
          destructive={confirmPrompt.destructive}
          onClose={() => setConfirmPrompt(null)}
          onConfirm={confirmPrompt.onConfirm}
          open={Boolean(confirmPrompt)}
          title={confirmPrompt.title}
        />
      )}
    </>
  )
})
