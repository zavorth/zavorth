/**
 * BOT SCREEN PANE — the desktop's live view of the agent's browser, plus the
 * human's wheel (Zavorth desktop parity with the hermes desktop's Screen).
 *
 * What this pane is allowed to do is deliberately narrow. It paints frames,
 * it asks the backend who holds the wheel, and it relays the operator's
 * explicit "take the wheel" / "hand back" intent. It never decides: the lease
 * is resolved server-side and every claim here is a cache of that truth,
 * epoch-guarded so a late frame can never move the UI backwards.
 *
 * Input scaling is the one piece of local arithmetic that matters: the frame
 * arrives at its own pixel dimensions (the server caps width), while the
 * operator clicks in CSS pixels. Click coordinates are mapped down to frame
 * space before they go on the wire — a wrong mapping would send the click to
 * the wrong place, which is worse than sending nothing.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useStore } from '@nanostores/react'

import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { useGatewayRequest } from '@/app/gateway/hooks/use-gateway-request'
import { useI18n } from '@/i18n'
import { BotScreenConnection } from '@/lib/bot-screen-connection'
import type { ScreenMouseInput } from '@/lib/bot-screen-types'
import {
  $botScreen,
  $canDrive,
  $screenUnavailable,
  resetBotScreen,
  setScreenError,
  setScreenPhase,
  setScreenTakingOver
} from '@/store/bot-screen'

/** Browser-session key the runtime scopes its Playwright browser to. */
const DEFAULT_SCREEN_SESSION_KEY = 'default_tenant'

export interface BotScreenPaneProps {
  sessionId?: string
}

export function BotScreenPane({ sessionId = DEFAULT_SCREEN_SESSION_KEY }: BotScreenPaneProps) {
  const { t } = useI18n()
  const copy = t.botScreen
  const { requestGateway } = useGatewayRequest()
  const state = useStore($botScreen)
  const canDrive = useStore($canDrive)
  const unavailable = useStore($screenUnavailable)

  const frameRef = useRef<HTMLDivElement | null>(null)
  const connectionRef = useRef<BotScreenConnection | null>(null)

  // One live view per pane instance. The connection owns its own reconnect
  // loop and hands back on unmount; the store is only ever written through it.
  useEffect(() => {
    const connection = new BotScreenConnection({ requestGateway, sessionId })
    connectionRef.current = connection
    void connection.connect()

    return () => {
      connection.close()
      connectionRef.current = null
      resetBotScreen()
    }
  }, [requestGateway, sessionId])

  const handleTakeOver = useCallback(async () => {
    const connection = connectionRef.current
    if (!connection) {
      return
    }
    setScreenTakingOver(true)
    const acquired = await connection.takeOver('operator took the wheel from the desktop')
    if (!acquired) {
      setScreenTakingOver(false)
      setScreenError(copy.lockedByOther)
    }
  }, [copy.lockedByOther])

  const handleHandBack = useCallback(async () => {
    const connection = connectionRef.current
    if (!connection) {
      return
    }
    setScreenTakingOver(true)
    await connection.handBack()
    setScreenTakingOver(false)
  }, [])

  /**
   * Maps a CSS-pixel pointer event inside the frame element into the frame's
   * own pixel space. Returns null when there is nothing to map into.
   */
  const toFrameCoordinates = useCallback(
    (event: { clientX: number; clientY: number }): { x: number; y: number } | null => {
      const element = frameRef.current
      const { frameWidth, frameHeight } = $botScreen.get()
      if (!element || frameWidth <= 0 || frameHeight <= 0) {
        return null
      }
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) {
        return null
      }
      const scaleX = frameWidth / rect.width
      const scaleY = frameHeight / rect.height
      return {
        x: Math.round((event.clientX - rect.left) * scaleX),
        y: Math.round((event.clientY - rect.top) * scaleY)
      }
    },
    []
  )

  // A pointer drag forwards move events; a tap forwards down+up. Both are
  // dropped when the operator does not hold the wheel (the runtime would
  // discard them too — the UI only refuses to advertise control it lacks).
  const forwardMouse = useCallback(
    (action: ScreenMouseInput['action'], event: React.MouseEvent<HTMLDivElement>, button?: ScreenMouseInput['button']) => {
      if (!canDrive) {
        return
      }
      const point = toFrameCoordinates(event)
      if (!point) {
        return
      }
      connectionRef.current?.sendInput({
        type: 'input.mouse',
        sessionId,
        action,
        x: point.x,
        y: point.y,
        ...(button ? { button } : {})
      })
    },
    [canDrive, sessionId, toFrameCoordinates]
  )

  const holderChip = useMemo(() => {
    switch (state.holder) {
      case 'human':
        return canDrive ? copy.chipYou : copy.chipSomeoneElse
      case 'agent':
        return copy.chipAgent
      default:
        return copy.chipNobody
    }
  }, [state.holder, canDrive, copy])

  const statusLine = useMemo(() => {
    if (state.error) {
      return state.error
    }
    switch (state.phase) {
      case 'connecting':
      case 'reconnecting':
        return copy.reconnecting
      case 'unavailable':
        return copy.offline
      case 'taken-over':
        return copy.lockedByOther
      case 'live':
        return canDrive ? copy.lockedByYou : copy.observing
      default:
        return copy.observing
    }
  }, [state.phase, state.error, canDrive, copy])

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-2" data-testid="bot-screen-pane">
      <header className="flex items-center gap-2">
        <span className="text-(--ui-text-secondary)" data-testid="bot-screen-holder-chip">
          {holderChip}
        </span>
        <span className="flex-1 truncate text-(--ui-text-tertiary)" data-testid="bot-screen-status">
          {statusLine}
        </span>
        {state.holder === 'human' ? (
          <Button
            disabled={state.takingOver || !canDrive}
            onClick={handleHandBack}
            size="micro"
            type="button"
            variant="outline"
          >
            <Codicon aria-hidden name="play-reverse" size="0.8rem" />
            <span>{state.takingOver ? copy.handing : copy.handBack}</span>
          </Button>
        ) : (
          <Button
            disabled={state.takingOver || unavailable}
            onClick={handleTakeOver}
            size="micro"
            type="button"
            variant="primary"
          >
            <Codicon aria-hidden name="rocket" size="0.8rem" />
            <span>{state.takingOver ? copy.taking : copy.takeOver}</span>
          </Button>
        )}
      </header>

      {unavailable ? (
        <div
          className="flex flex-1 items-center justify-center rounded-md border border-(--ui-border-subtle) text-(--ui-text-tertiary)"
          data-testid="bot-screen-offline"
        >
          {copy.offline}
        </div>
      ) : (
        <div
          aria-label={copy.paneTitle}
          className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-(--ui-border-subtle) bg-black"
          data-testid="bot-screen-frame"
          onMouseDown={(event) => forwardMouse('down', event, 'left')}
          onMouseMove={(event) => {
            if (event.buttons === 0) {
              return
            }
            forwardMouse('move', event)
          }}
          onMouseUp={(event) => forwardMouse('up', event, 'left')}
          onWheel={(event) => {
            if (!canDrive) {
              return
            }
            const point = toFrameCoordinates(event)
            if (!point) {
              return
            }
            connectionRef.current?.sendInput({
              type: 'input.mouse',
              sessionId,
              action: 'wheel',
              x: point.x,
              y: point.y,
              deltaX: -event.deltaX,
              deltaY: -event.deltaY
            })
          }}
          ref={frameRef}
          role="presentation"
          style={{ cursor: canDrive ? 'crosshair' : 'default' }}
        >
          {state.frameDataUrl ? (
            <img
              alt=""
              className="block h-full w-full object-contain"
              data-testid="bot-screen-image"
              draggable={false}
              src={state.frameDataUrl}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-(--ui-text-tertiary)">
              {copy.noFrame}
            </div>
          )}
          {canDrive ? (
            <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55 p-1 text-center text-(--ui-text-secondary)">
              {copy.inputHint}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}
