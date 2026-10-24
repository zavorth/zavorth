import { memo, useCallback, useEffect, useState, type ReactElement } from 'react'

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
  type SessionControlHeartbeat
} from '@/store/session-control'

import { type ConfirmState, formatHeartbeatCountdown, formatHeartbeatInterval } from './session-control-utils'

interface HeartbeatSectionProps {
  heartbeat: SessionControlHeartbeat
  sessionId: string
  pendingAction: SessionControlAction | null
  onFeedback: (error: string | null, success: string | null) => void
}

function useHeartbeatPulse(isActive: boolean): number {
  const [currentTimestamp, setCurrentTimestamp] = useState(() => Date.now())

  useEffect(() => {
    if (!isActive) {
      return
    }

    const intervalHandle = window.setInterval(() => {
      setCurrentTimestamp(Date.now())
    }, 1000)

    return () => window.clearInterval(intervalHandle)
  }, [isActive])

  return currentTimestamp
}

export const SessionControlHeartbeatSection = memo(function SessionControlHeartbeatSection({
  heartbeat,
  sessionId,
  pendingAction,
  onFeedback
}: HeartbeatSectionProps): ReactElement {
  const { t } = useI18n()
  const ctrlTranslations = t.statusStack.control

  const [confirmPrompt, setConfirmPrompt] = useState<ConfirmState | null>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const isOperationBusy = Boolean(pendingAction)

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

  const isPaused = heartbeat.status === 'paused'
  const stateLabel = isPaused ? ctrlTranslations.heartbeatPaused : ctrlTranslations.heartbeatActive
  const currentNow = useHeartbeatPulse(heartbeat.status === 'active')
  const intervalDisplay = formatHeartbeatInterval(heartbeat.interval_seconds, t)
  const dueAnchorTimestamp = (heartbeat.last_fired_at || heartbeat.created_at) + heartbeat.interval_seconds
  const dueAnchorMs = dueAnchorTimestamp > 1e11 ? dueAnchorTimestamp : dueAnchorTimestamp * 1000
  const isOverdue = heartbeat.status === 'active' && dueAnchorMs <= currentNow

  const scheduleDescriptor =
    heartbeat.status === 'active'
      ? ` · ${isOverdue ? ctrlTranslations.heartbeatDueWaitingForIdle : ctrlTranslations.heartbeatNext(formatHeartbeatCountdown(dueAnchorTimestamp, currentNow))}`
      : ''

  const pulseToneClass = isPaused ? 'text-red-500' : isOverdue ? 'text-amber-500' : 'text-emerald-500'
  const compositeLabel = `${stateLabel} · ${intervalDisplay}${scheduleDescriptor}`

  const requestHeartbeatPurge = () => {
    setConfirmPrompt({
      title: ctrlTranslations.clearHeartbeatConfirmTitle,
      description: ctrlTranslations.clearHeartbeatConfirmBody,
      destructive: true,
      confirmLabel: ctrlTranslations.clearHeartbeat,
      onConfirm: async () => {
        await executeControlAction('heartbeat.clear')
      }
    })
  }

  const renderActionItems = (isContextMenu = false) => {
    const MenuItemComponent = isContextMenu ? ContextMenuItem : DropdownMenuItem
    const SeparatorComponent = isContextMenu ? ContextMenuSeparator : DropdownMenuSeparator

    return (
      <>
        {heartbeat.status === 'active' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void executeControlAction('heartbeat.pause')}>
            <Codicon name="debug-pause" size="0.8rem" />
            <span>{ctrlTranslations.pauseHeartbeat}</span>
          </MenuItemComponent>
        )}
        {heartbeat.status === 'paused' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void executeControlAction('heartbeat.resume')}>
            <Codicon name="play" size="0.8rem" />
            <span>{ctrlTranslations.resumeHeartbeat}</span>
          </MenuItemComponent>
        )}
        <SeparatorComponent />
        <MenuItemComponent disabled={isOperationBusy} onSelect={requestHeartbeatPurge} variant="destructive">
          <Codicon name="trash" size="0.8rem" />
          <span>{ctrlTranslations.clearHeartbeat}</span>
        </MenuItemComponent>
      </>
    )
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-slot="session-control-heartbeat">
            <StatusSection
              accessory={
                <DropdownMenu onOpenChange={setIsMenuOpen} open={isMenuOpen}>
                  <span className="inline-flex">
                    <DropdownMenuTrigger asChild>
                      <Button
                        aria-haspopup="menu"
                        aria-label={ctrlTranslations.heartbeatActions}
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
                  <DropdownMenuContent align="end" className="w-44">
                    {renderActionItems(false)}
                  </DropdownMenuContent>
                </DropdownMenu>
              }
              defaultCollapsed={true}
              icon={<Codicon className={pulseToneClass} name="pulse" size="0.8rem" />}
              label={compositeLabel}
            >
              <div>
                <StatusControlRow className="text-[0.73rem] leading-4 text-foreground/92 break-words" icon="bell">
                  {heartbeat.prompt}
                </StatusControlRow>
                <StatusControlRow icon="history">
                  {ctrlTranslations.heartbeatFiredCount(heartbeat.fire_count)}
                </StatusControlRow>
              </div>
            </StatusSection>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-44">{renderActionItems(true)}</ContextMenuContent>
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
