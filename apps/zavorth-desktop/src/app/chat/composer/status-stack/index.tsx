import { useStore } from '@nanostores/react'
import { type ReactElement, type ReactNode, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router'

import { blurComposerInput } from '@/app/chat/composer/focus'
import { useComposerSurfaceId } from '@/app/chat/composer/scope'
import { AGENTS_ROUTE } from '@/app/routes'
import type { SubmitTextOptions } from '@/app/session/hooks/use-prompt-actions/utils'
import { BillingBanner } from '@/components/billing-banner'
import { composerDockCard } from '@/components/chat/composer-dock'
import { StatusSection } from '@/components/chat/status-section'
import { FreeTierNoticeStrip, useFreeTierNoticeOwner } from '@/components/free-tier/notice-strip'
import { usePaneVisible } from '@/components/pane-shell/pane-visibility'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { GlyphSpinner } from '@/components/ui/glyph-spinner'
import { Tip, TipKeybindLabel } from '@/components/ui/tooltip'
import { type Translations, useI18n } from '@/i18n'
import { useSessionSlice, useStoreSelector } from '@/lib/use-session-slice'
import { cn } from '@/lib/utils'
import { $billingBlock } from '@/store/billing-block'
import {
  $statusItemsBySession,
  type ComposerStatusItem,
  dismissBackgroundProcess,
  groupStatusItems,
  refreshBackgroundProcesses,
  type StatusGroup,
  stopBackgroundProcess
} from '@/store/composer-status'
import { $freeTierRoute, $freeTierStatus, freeTierStripPending } from '@/store/free-tier'
import { $previewStatusBySession, dismissPreviewArtifact } from '@/store/preview-status'
import { $sessionControlBySession, refreshSessionControl } from '@/store/session-control'
import { $threadScrolledUpBySession } from '@/store/thread-scroll'
import { openSessionInNewWindow } from '@/store/windows'

import { PreviewStatusRow } from './preview-row'
import { SessionControlSections } from './session-control'
import { useSessionValue } from './session-control-utils'
import { StatusItemRow } from './status-row'
import { SubagentSection } from './subagent-section'
import { useSubagentSnapshot } from './use-subagent-snapshot'

const BACKGROUND_HEARTBEAT_POLL_INTERVAL_MS = 5000

const isLocalhostTargetUrl = (targetUrl: string): boolean =>
  /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0)\b/i.test(targetUrl)

const STATUS_GROUP_ICONS: Record<StatusGroup['type'], string> = {
  goal: 'target',
  todo: 'checklist',
  subagent: 'agent',
  background: 'server-process'
}

function resolveGroupLabel(group: StatusGroup, statusTranslations: Translations['statusStack']): string {
  if (group.type === 'goal') {
    const goalState = group.items[0]?.goalStatus
    return goalState === 'paused'
      ? statusTranslations.goalPaused
      : goalState === 'waiting'
        ? statusTranslations.goalWaiting
        : goalState === 'done'
          ? statusTranslations.goalDone
          : statusTranslations.goalActive
  }

  if (group.type === 'todo') {
    const completedTodos = group.items.filter(item => item.todoStatus === 'completed').length
    return statusTranslations.todos(completedTodos, group.items.length)
  }

  return group.type === 'subagent'
    ? statusTranslations.subagents(group.items.length)
    : statusTranslations.background(group.items.length)
}

function isGroupExecutingTodo(group: StatusGroup): boolean {
  return (
    group.type === 'todo' &&
    group.items.some(item => item.todoStatus === 'in_progress' && item.state === 'running')
  )
}

interface ComposerStatusStackProps {
  onSubmit?: (value: string, options?: SubmitTextOptions) => Promise<boolean> | boolean
  queue: ReactNode
  sessionId: null | string
}

export function ComposerStatusStack({
  onSubmit,
  queue,
  sessionId
}: ComposerStatusStackProps): ReactElement | null {
  const { t } = useI18n()
  const navigate = useNavigate()
  useSubagentSnapshot(sessionId)

  const sessionStatusItems = useSessionSlice($statusItemsBySession, sessionId)
  const sessionPreviewItems = useSessionSlice($previewStatusBySession, sessionId)
  const sessionControl = useSessionValue($sessionControlBySession, sessionId)

  const activeSurfaceId = useComposerSurfaceId()
  const activeSessionTarget = sessionId ?? activeSurfaceId

  const isThreadScrolledUp = useStoreSelector($threadScrolledUpBySession, scrollStateMap =>
    Boolean(activeSessionTarget && scrollStateMap[activeSessionTarget])
  )

  const billingState = useStore($billingBlock)
  const freeTierStatus = useStore($freeTierStatus)
  const freeTierRoute = useStore($freeTierRoute)
  const ownsNoticeStrip = useFreeTierNoticeOwner()
  const showFreeTierNotice = ownsNoticeStrip && freeTierStripPending(freeTierStatus, freeTierRoute)

  const hasStructuredControl = sessionControl?.capability === 'supported'

  const classifiedGroups = useMemo(() => {
    const rawGroups = groupStatusItems(sessionStatusItems)
    if (hasStructuredControl) {
      return rawGroups.filter(g => g.type !== 'goal')
    }
    return rawGroups
  }, [sessionStatusItems, hasStructuredControl])

  useEffect(() => {
    if (sessionId) {
      void refreshBackgroundProcesses(sessionId)
      void refreshSessionControl(sessionId)
    }
  }, [sessionId])

  const hasRunningBackgroundTasks = classifiedGroups.some(
    group => group.type === 'background' && group.items.some(item => item.state === 'running')
  )

  const activePreviews = sessionPreviewItems.filter(
    item => hasRunningBackgroundTasks || !isLocalhostTargetUrl(item.target)
  )

  const isCurrentPaneVisible = usePaneVisible()

  useEffect(() => {
    if (!sessionId || !hasRunningBackgroundTasks || !isCurrentPaneVisible) {
      return
    }

    const pollingInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshBackgroundProcesses(sessionId)
      }
    }, BACKGROUND_HEARTBEAT_POLL_INTERVAL_MS)

    return () => clearInterval(pollingInterval)
  }, [hasRunningBackgroundTasks, sessionId, isCurrentPaneVisible])

  const handleOpenAgents = () => navigate(AGENTS_ROUTE)

  const handleOpenSubagent = (item: ComposerStatusItem) =>
    item.sessionId ? void openSessionInNewWindow(item.sessionId, { watch: true }) : handleOpenAgents()

  const renderedPreviewRows =
    activePreviews.length > 0 && sessionId
      ? activePreviews.map(item => (
          <PreviewStatusRow
            item={item}
            key={item.id}
            onDismiss={artifactKey => dismissPreviewArtifact(sessionId, artifactKey)}
          />
        ))
      : []

  const sectionStack: { key: string; node: ReactNode }[] = []

  if (billingState && sessionId && billingState.sessionId === sessionId) {
    sectionStack.push({ key: 'billing', node: <BillingBanner sessionId={sessionId} /> })
  }

  if (showFreeTierNotice) {
    sectionStack.push({ key: 'free-tier', node: <FreeTierNoticeStrip /> })
  }

  const hasSessionControlContent = Boolean(
    sessionControl &&
    (sessionControl.error ||
      sessionControl.snapshot?.goal ||
      sessionControl.snapshot?.loop ||
      sessionControl.snapshot?.heartbeat)
  )

  if (sessionId && sessionControl && hasSessionControlContent) {
    sectionStack.push({
      key: 'session-control',
      node: <SessionControlSections entry={sessionControl} onSubmit={onSubmit} sessionId={sessionId} />
    })
  }

  for (const group of classifiedGroups) {
    if (group.type === 'subagent' && sessionId) {
      sectionStack.push({ key: group.type, node: <SubagentSection key={sessionId} sessionId={sessionId} /> })
      continue
    }

    sectionStack.push({
      key: group.type,
      node: (
        <StatusSection
          accessory={
            group.type === 'subagent' ? (
              <Tip label={<TipKeybindLabel actionId="nav.agents" text={t.statusStack.agents} />}>
                <Button
                  className="text-muted-foreground/75 hover:text-foreground/90"
                  onClick={handleOpenAgents}
                  size="micro"
                  type="button"
                  variant="text"
                >
                  {t.statusStack.agents}
                </Button>
              </Tip>
            ) : undefined
          }
          collapsedIndicator={
            isGroupExecutingTodo(group) ? (
              <GlyphSpinner
                ariaLabel={t.statusStack.running}
                className="text-[0.8rem] leading-none text-muted-foreground/80"
                spinner="braille"
              />
            ) : undefined
          }
          defaultCollapsed={group.type !== 'todo'}
          icon={<Codicon className="text-muted-foreground/70" name={STATUS_GROUP_ICONS[group.type]} size="0.8rem" />}
          label={resolveGroupLabel(group, t.statusStack)}
        >
          {group.items.map(item => (
            <StatusItemRow
              item={item}
              key={item.id}
              onDismiss={sessionId ? id => dismissBackgroundProcess(sessionId, id) : undefined}
              onOpen={() => handleOpenSubagent(item)}
              onStop={sessionId ? id => void stopBackgroundProcess(sessionId, id) : undefined}
            />
          ))}
        </StatusSection>
      )
    })
  }

  if (queue) {
    sectionStack.push({ key: 'queue', node: queue })
  }

  if (renderedPreviewRows.length > 0) {
    sectionStack.push({
      key: 'preview',
      node: <div className="status-artifacts">{renderedPreviewRows}</div>
    })
  }

  if (sectionStack.length === 0) {
    return null
  }

  return (
    <div
      className="flex max-h-[40vh] min-h-0 flex-col overflow-hidden"
      data-slot="composer-status-stack"
      onPointerDownCapture={() => blurComposerInput()}
    >
      <div
        className={cn(
          composerDockCard('top'),
          'mx-2 flex min-h-0 max-h-[inherit] shrink flex-col overflow-hidden rounded-b-none border-b border-b-transparent'
        )}
      >
        <div className="min-h-0 overflow-y-auto overscroll-y-contain" data-slot="status-stack-scroll">
          <div
            className={cn(
              'transition-opacity duration-200 ease-out',
              isThreadScrolledUp ? 'opacity-30 group-hover/composer:opacity-100' : 'opacity-100'
            )}
            data-slot="status-stack-content"
          >
            {sectionStack.map(section => (
              <div data-slot="status-stack-section" key={section.key}>
                {section.node}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
