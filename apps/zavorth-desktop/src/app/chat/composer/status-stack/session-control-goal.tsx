import { memo, useCallback, useState } from 'react'

import { queueKickoffIfSessionBusy } from '@/app/session/hooks/use-prompt-actions/queue-if-busy'
import type { SubmitTextOptions } from '@/app/session/hooks/use-prompt-actions/utils'
import { StatusControlRow } from '@/components/chat/status-control-row'
import { StatusPendingIcon } from '@/components/chat/status-pending-icon'
import { StatusRow } from '@/components/chat/status-row'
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tip } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import {
  runSessionControlAction,
  type SessionControlAction,
  type SessionControlActionArgs,
  type SessionControlGoal
} from '@/store/session-control'

import type { ConfirmState } from './session-control-utils'

interface GoalSectionProps {
  goal: SessionControlGoal
  onFeedback: (error: string | null, success: string | null) => void
  onSubmit?: (value: string, options?: SubmitTextOptions) => Promise<boolean> | boolean
  pendingAction: SessionControlAction | null
  sessionId: string
}

export const SessionControlGoalSection = memo(function SessionControlGoalSection({
  goal,
  onFeedback,
  onSubmit,
  pendingAction,
  sessionId
}: GoalSectionProps) {
  const { t } = useI18n()
  const statusLocale = t.statusStack
  const controlLocale = statusLocale.control

  const [isDetailsOpen, setIsDetailsOpen] = useState(false)
  const [isAddCriterionOpen, setIsAddCriterionOpen] = useState(false)
  const [criterionErrorMessage, setCriterionErrorMessage] = useState<string | null>(null)
  const [criterionInputText, setCriterionInputText] = useState('')
  const [activeConfirmation, setActiveConfirmation] = useState<ConfirmState | null>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  const isOperationBusy = Boolean(pendingAction)

  const dispatchGoalAction = useCallback(
    async (
      action: SessionControlAction,
      args?: SessionControlActionArgs,
      onFailure?: (msg: string) => void
    ): Promise<boolean> => {
      onFeedback(null, null)

      try {
        const dispatchResult = await runSessionControlAction(sessionId, action, args)

        if (dispatchResult.type === 'send') {
          if (!dispatchResult.message || !onSubmit) {
            onFeedback(controlLocale.continuationFailed, null)
            onFailure?.(controlLocale.continuationFailed)
            return false
          }

          const queueOutcome = queueKickoffIfSessionBusy({
            displayText: dispatchResult.display ?? undefined,
            sessionId,
            text: dispatchResult.message
          })

          if (queueOutcome !== 'idle') {
            const feedbackText =
              queueOutcome === 'queued' ? controlLocale.continuationQueued : controlLocale.continuationBusy
            onFeedback(queueOutcome === 'queued' ? null : feedbackText, queueOutcome === 'queued' ? feedbackText : null)
            return queueOutcome === 'queued'
          }

          const wasSubmitted = await onSubmit(dispatchResult.message, {
            displayKind: 'hidden',
            sessionId
          })

          if (!wasSubmitted) {
            onFeedback(controlLocale.continuationFailed, null)
            onFailure?.(controlLocale.continuationFailed)
            return false
          }
        }

        onFeedback(null, controlLocale.actionSucceeded)
        return true
      } catch (err) {
        const failureMessage = err instanceof Error ? err.message : String(err)
        const formattedFailure = controlLocale.actionFailed(failureMessage)
        onFeedback(formattedFailure, null)
        onFailure?.(formattedFailure)
        return false
      }
    },
    [sessionId, onSubmit, onFeedback, controlLocale]
  )

  const copyCriterion = useCallback(
    async (textToCopy: string) => {
      try {
        await navigator.clipboard.writeText(textToCopy)
        onFeedback(null, controlLocale.copySuccess)
      } catch {
        onFeedback(controlLocale.copyFailure, null)
      }
    },
    [onFeedback, controlLocale]
  )

  const computedDisplayState: 'active' | 'done' | 'paused' | 'waiting' = goal.wait_barrier
    ? 'waiting'
    : goal.status === 'paused'
      ? 'paused'
      : goal.status === 'done'
        ? 'done'
        : 'active'

  const resolvedIconColorClass =
    goal.last_verdict === 'blocked'
      ? 'text-red-500'
      : computedDisplayState === 'done'
        ? 'text-muted-foreground/70'
        : computedDisplayState === 'active'
          ? 'text-emerald-500'
          : 'text-amber-500'

  const currentStatusTitle =
    goal.last_verdict === 'blocked'
      ? statusLocale.goalBlocked
      : computedDisplayState === 'waiting'
        ? statusLocale.goalWaiting
        : computedDisplayState === 'paused'
          ? statusLocale.goalPaused
          : computedDisplayState === 'done'
            ? statusLocale.goalDone
            : statusLocale.goalActive

  const combinedHeaderTitle =
    computedDisplayState === 'done'
      ? `${currentStatusTitle} · ${controlLocale.goalDoneTurns(goal.turns_used)}`
      : goal.max_turns > 0
        ? `${currentStatusTitle} · ${controlLocale.goalActiveTurns(goal.turns_used, goal.max_turns)}`
        : goal.turns_used > 0
          ? `${currentStatusTitle} · ${controlLocale.goalTurn(goal.turns_used)}`
          : currentStatusTitle

  const requestClearGoalConfirmation = () => {
    setActiveConfirmation({
      confirmLabel: controlLocale.clearGoal,
      description: controlLocale.clearGoalConfirmBody,
      destructive: true,
      onConfirm: async () => {
        await dispatchGoalAction('goal.clear')
      },
      title: controlLocale.clearGoalConfirmTitle
    })
  }

  const requestRemoveCriterionConfirmation = (criterionIndex: number) => {
    setActiveConfirmation({
      confirmLabel: controlLocale.removeCriterion(criterionIndex),
      description: controlLocale.removeCriterionConfirmBody(criterionIndex),
      destructive: true,
      onConfirm: async () => {
        await dispatchGoalAction('subgoal.remove', { index: criterionIndex })
      },
      title: controlLocale.removeCriterionConfirmTitle(criterionIndex)
    })
  }

  const requestClearCriteriaConfirmation = () => {
    setActiveConfirmation({
      confirmLabel: controlLocale.clearCriteria,
      description: controlLocale.clearCriteriaConfirmBody,
      destructive: true,
      onConfirm: async () => {
        await dispatchGoalAction('subgoal.clear')
      },
      title: controlLocale.clearCriteriaConfirmTitle
    })
  }

  const handleOpenAddCriterion = () => {
    setCriterionErrorMessage(null)
    setIsAddCriterionOpen(true)
  }

  const hasExpandedContractDetails = Boolean(
    goal.contract.outcome ||
      goal.contract.verification ||
      goal.contract.constraints ||
      goal.contract.boundaries ||
      goal.contract.stop_when ||
      goal.wait_barrier ||
      goal.gates.length > 0
  )

  const renderActionMenuItems = (isContextMenuVariant = false) => {
    const MenuItemComponent = isContextMenuVariant ? ContextMenuItem : DropdownMenuItem
    const SeparatorComponent = isContextMenuVariant ? ContextMenuSeparator : DropdownMenuSeparator

    return (
      <>
        {hasExpandedContractDetails && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => setIsDetailsOpen(true)}>
            <Codicon name="eye" size="0.8rem" />
            <span>{controlLocale.viewDetails}</span>
          </MenuItemComponent>
        )}
        {computedDisplayState !== 'done' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={handleOpenAddCriterion}>
            <Codicon name="add" size="0.8rem" />
            <span>{controlLocale.addCriterion}</span>
          </MenuItemComponent>
        )}
        {(hasExpandedContractDetails || computedDisplayState !== 'done') && <SeparatorComponent />}
        {computedDisplayState === 'active' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void dispatchGoalAction('goal.pause')}>
            <Codicon name="debug-pause" size="0.8rem" />
            <span>{controlLocale.pauseGoal}</span>
          </MenuItemComponent>
        )}
        {computedDisplayState === 'paused' && (
          <MenuItemComponent disabled={isOperationBusy} onSelect={() => void dispatchGoalAction('goal.resume')}>
            <Codicon name="play" size="0.8rem" />
            <span>{controlLocale.resumeGoal}</span>
          </MenuItemComponent>
        )}
        {computedDisplayState === 'waiting' && (
          <>
            <MenuItemComponent disabled={isOperationBusy} onSelect={() => void dispatchGoalAction('goal.unwait')}>
              <Codicon name="play" size="0.8rem" />
              <span>{controlLocale.resumeNow}</span>
            </MenuItemComponent>
            <MenuItemComponent disabled={isOperationBusy} onSelect={() => void dispatchGoalAction('goal.pause')}>
              <Codicon name="debug-pause" size="0.8rem" />
              <span>{controlLocale.pauseGoal}</span>
            </MenuItemComponent>
          </>
        )}
        <MenuItemComponent disabled={isOperationBusy} onSelect={requestClearGoalConfirmation} variant="destructive">
          <Codicon name="trash" size="0.8rem" />
          <span>{controlLocale.clearGoal}</span>
        </MenuItemComponent>
      </>
    )
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div data-slot="session-control-goal">
            <StatusSection
              accessory={
                <DropdownMenu onOpenChange={setIsMenuOpen} open={isMenuOpen}>
                  <span className="inline-flex">
                    <DropdownMenuTrigger asChild>
                      <Button
                        aria-haspopup="menu"
                        aria-label={controlLocale.goalActions}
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
                    {renderActionMenuItems(false)}
                  </DropdownMenuContent>
                </DropdownMenu>
              }
              icon={<Codicon className={resolvedIconColorClass} name="target" size="0.8rem" />}
              label={combinedHeaderTitle}
            >
              <div>
                <StatusControlRow className="text-[0.73rem] leading-4 text-foreground/92 break-words" icon="flag">
                  {goal.title}
                </StatusControlRow>
                {!isDetailsOpen && goal.wait_barrier && (
                  <StatusControlRow>
                    {goal.wait_barrier.reason
                      ? `${controlLocale.waitBarrierTitle}: ${goal.wait_barrier.reason}`
                      : controlLocale.waitBarrierTitle}
                  </StatusControlRow>
                )}
                {!goal.wait_barrier && goal.paused_reason && (
                  <StatusControlRow>{goal.paused_reason}</StatusControlRow>
                )}
                {!goal.wait_barrier && !goal.paused_reason && goal.last_reason && (
                  <StatusControlRow>{goal.last_reason}</StatusControlRow>
                )}
                {hasExpandedContractDetails && (
                  <StatusControlRow icon="eye">
                    <Button
                      className="text-[0.7rem] text-muted-foreground/75 hover:text-foreground/90"
                      onClick={() => setIsDetailsOpen(true)}
                      size="inline"
                      type="button"
                      variant="text"
                    >
                      {controlLocale.viewDetails}
                    </Button>
                  </StatusControlRow>
                )}

                <div className="mt-1.5 border-t border-(--ui-stroke-tertiary)/40 pt-1.5">
                  <StatusRow
                    className="text-[0.68rem] font-medium text-muted-foreground/75"
                    leading={
                      <span aria-hidden="true" className="inline-flex text-muted-foreground/70" data-slot="criteria-state-marker">
                        <Codicon name="checklist" size="0.8rem" />
                      </span>
                    }
                    trailing={
                      <div className="flex items-center gap-1">
                        <Button
                          className="text-[0.68rem] text-muted-foreground/75 hover:text-foreground/90"
                          disabled={isOperationBusy}
                          onClick={handleOpenAddCriterion}
                          size="micro"
                          type="button"
                          variant="text"
                        >
                          {controlLocale.addCriterion}
                        </Button>
                        {goal.subgoals.length > 0 && (
                          <Button
                            className="text-[0.68rem] text-muted-foreground/60 hover:text-destructive"
                            disabled={isOperationBusy}
                            onClick={requestClearCriteriaConfirmation}
                            size="micro"
                            type="button"
                            variant="text"
                          >
                            {controlLocale.clearCriteria}
                          </Button>
                        )}
                      </div>
                    }
                    trailingVisible
                  >
                    {controlLocale.criteriaHeader(goal.subgoals.length)}
                  </StatusRow>

                  {goal.subgoals.length > 0 && (
                    <div>
                      {goal.subgoals.map((subgoalText, index) => {
                        const displayNumber = index + 1

                        return (
                          <StatusRow
                            className="text-xs leading-4 text-foreground/85"
                            depth={1}
                            key={`${displayNumber}-${subgoalText}`}
                            leading={<StatusPendingIcon />}
                            trailing={
                              <div className="flex shrink-0 items-center gap-0.5">
                                <Tip label={controlLocale.copyCriterion(displayNumber)}>
                                  <Button
                                    aria-label={controlLocale.copyCriterion(displayNumber)}
                                    className="size-6 rounded text-muted-foreground/60 hover:text-foreground/90"
                                    onClick={() => void copyCriterion(subgoalText)}
                                    size="icon-xs"
                                    type="button"
                                    variant="ghost"
                                  >
                                    <Codicon name="copy" size="0.7rem" />
                                  </Button>
                                </Tip>
                                <Button
                                  aria-label={controlLocale.removeCriterion(displayNumber)}
                                  className="size-6 rounded text-muted-foreground/60 hover:text-destructive"
                                  disabled={isOperationBusy}
                                  onClick={() => requestRemoveCriterionConfirmation(displayNumber)}
                                  size="icon-xs"
                                  type="button"
                                  variant="ghost"
                                >
                                  <Codicon name="close" size="0.7rem" />
                                </Button>
                              </div>
                            }
                          >
                            <span className="sr-only">{displayNumber}.</span>
                            <span className="break-words">{subgoalText}</span>
                          </StatusRow>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </StatusSection>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-44">{renderActionMenuItems(true)}</ContextMenuContent>
      </ContextMenu>

      <Dialog
        onOpenChange={isOpen => {
          if (!isOpen) {
            setIsAddCriterionOpen(false)
            setCriterionErrorMessage(null)
          }
        }}
        open={isAddCriterionOpen}
      >
        <DialogContent className="max-w-md">
          <form
            onSubmit={async event => {
              event.preventDefault()
              const sanitizedText = criterionInputText.trim()

              if (!sanitizedText || isOperationBusy) {
                return
              }

              setCriterionErrorMessage(null)
              const wasAdded = await dispatchGoalAction('subgoal.add', { text: sanitizedText }, setCriterionErrorMessage)

              if (wasAdded) {
                setCriterionInputText('')
                setIsAddCriterionOpen(false)
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>{controlLocale.addCriterionDialogTitle}</DialogTitle>
              <DialogDescription>{controlLocale.addCriterionPlaceholder}</DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <textarea
                aria-label={controlLocale.criterionLabel}
                autoFocus
                className="w-full rounded-md border border-(--ui-stroke-secondary) bg-transparent p-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
                disabled={isOperationBusy}
                onChange={event => setCriterionInputText(event.target.value)}
                placeholder={controlLocale.addCriterionPlaceholder}
                rows={3}
                value={criterionInputText}
              />
            </div>
            {criterionErrorMessage && (
              <div className="text-xs text-destructive" role="alert">
                {criterionErrorMessage}
              </div>
            )}
            <DialogFooter>
              <Button
                disabled={isOperationBusy}
                onClick={() => setIsAddCriterionOpen(false)}
                type="button"
                variant="ghost"
              >
                {t.common.cancel}
              </Button>
              <Button disabled={isOperationBusy || !criterionInputText.trim()} type="submit">
                {controlLocale.add}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog onOpenChange={isOpen => !isOpen && setIsDetailsOpen(false)} open={isDetailsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{controlLocale.goalDetailsTitle}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                {controlLocale.objectiveLabel}
              </div>
              <div className="mt-0.5 text-foreground leading-relaxed break-words">{goal.title}</div>
            </div>

            {goal.contract.outcome && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.contractOutcome}
                </div>
                <div className="mt-0.5 text-foreground/90 leading-relaxed">{goal.contract.outcome}</div>
              </div>
            )}
            {goal.contract.verification && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.contractVerification}
                </div>
                <div className="mt-0.5 text-foreground/90 leading-relaxed">{goal.contract.verification}</div>
              </div>
            )}
            {goal.contract.constraints && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.contractConstraints}
                </div>
                <div className="mt-0.5 text-foreground/90 leading-relaxed">{goal.contract.constraints}</div>
              </div>
            )}
            {goal.contract.boundaries && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.contractBoundaries}
                </div>
                <div className="mt-0.5 text-foreground/90 leading-relaxed">{goal.contract.boundaries}</div>
              </div>
            )}
            {goal.contract.stop_when && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.contractStopWhen}
                </div>
                <div className="mt-0.5 text-foreground/90 leading-relaxed">{goal.contract.stop_when}</div>
              </div>
            )}

            {goal.wait_barrier && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.waitBarrierTitle}
                </div>
                <div className="mt-0.5 text-foreground/90 leading-relaxed">
                  {goal.wait_barrier.type === 'until' &&
                    controlLocale.waitUntil(new Date(goal.wait_barrier.until_at * 1000).toLocaleTimeString())}
                  {goal.wait_barrier.type === 'session' && controlLocale.waitSession(goal.wait_barrier.target)}
                  {goal.wait_barrier.type === 'pid' && controlLocale.waitPid(goal.wait_barrier.target)}
                  {goal.wait_barrier.reason && (
                    <div className="italic text-muted-foreground/80 mt-0.5">{goal.wait_barrier.reason}</div>
                  )}
                </div>
              </div>
            )}

            {goal.gates.length > 0 && (
              <div>
                <div className="font-semibold text-muted-foreground/75 uppercase tracking-wider text-[0.68rem]">
                  {controlLocale.qualityGatesTitle}
                </div>
                <div className="mt-1 space-y-1.5">
                  {goal.gates.map((gate, i) => (
                    <div
                      className="rounded border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-active-background)/20 p-2"
                      key={`${i}-${gate.command}`}
                    >
                      <div className="font-mono text-[0.7rem] text-foreground/95">{gate.command}</div>
                      <div className="mt-1 flex items-center gap-2 text-[0.68rem] text-muted-foreground/80">
                        <span>{controlLocale.gateAttempts(gate.attempts, gate.max_retries)}</span>
                        <span className="text-muted-foreground/40">·</span>
                        <span>{controlLocale.gateTimeout(gate.timeout_seconds)}</span>
                        <span className="text-muted-foreground/40">·</span>
                        <span>{controlLocale.gateLastExit(gate.last_exit_code)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setIsDetailsOpen(false)} type="button">
              {t.common.close}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {activeConfirmation && (
        <ConfirmDialog
          cancelLabel={t.common.cancel}
          confirmLabel={activeConfirmation.confirmLabel}
          description={activeConfirmation.description}
          destructive={activeConfirmation.destructive}
          onClose={() => setActiveConfirmation(null)}
          onConfirm={activeConfirmation.onConfirm}
          open={Boolean(activeConfirmation)}
          title={activeConfirmation.title}
        />
      )}
    </>
  )
})
