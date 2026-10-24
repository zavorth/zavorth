import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'

import { sessionTitle } from '@/lib/chat-runtime'
import { cn } from '@/lib/utils'
import { $switcherIndex, $switcherOpen, $switcherSessions, closeSwitcher } from '@/store/session-switcher'

import { SessionStatusDot } from './chat/session-status-dot'
import { HUD_ITEM, HUD_POSITION, HUD_SURFACE, HUD_TEXT } from './floating-hud'
import { openSession } from './open-session'

export function SessionSwitcher() {
  const isSwitcherOpen = useStore($switcherOpen)
  const availableSessions = useStore($switcherSessions)
  const activeSwitcherIndex = useStore($switcherIndex)
  const routerNavigate = useNavigate()

  const highlightedItemRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    highlightedItemRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeSwitcherIndex, isSwitcherOpen])

  if (!isSwitcherOpen || availableSessions.length === 0) {
    return null
  }

  const handleSelectSession = (sessionId: string) => {
    closeSwitcher()
    openSession(sessionId, routerNavigate)
  }

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-(--z-switcher-backdrop)"
        onMouseDown={event => {
          event.preventDefault()
          closeSwitcher()
        }}
      />
      <div
        className={cn(
          HUD_POSITION,
          HUD_SURFACE,
          'dt-portal-scrollbar z-(--z-switcher) max-h-[min(22rem,64vh)] w-[min(19rem,calc(100vw-2rem))] select-none overflow-y-auto p-1'
        )}
      >
        {availableSessions.map((session, itemIndex) => {
          const isSelected = itemIndex === activeSwitcherIndex

          return (
            <div
              className={cn(
                'row-hover flex items-center rounded leading-tight',
                HUD_ITEM,
                HUD_TEXT,
                isSelected ? 'bg-accent text-accent-foreground' : 'text-(--ui-text-secondary)'
              )}
              key={session.id}
              onMouseDown={event => {
                event.preventDefault()
                handleSelectSession(session.id)
              }}
              ref={isSelected ? highlightedItemRef : undefined}
            >
              <SessionStatusDot className="shrink-0" session={session} storedSessionId={session.id} />
              <span className="min-w-0 flex-1 truncate">{sessionTitle(session)}</span>
              {itemIndex < 9 && (
                <span
                  className={cn(
                    'shrink-0 font-mono text-[0.625rem] tabular-nums',
                    isSelected ? 'text-accent-foreground/70' : 'text-(--ui-text-quaternary)'
                  )}
                >
                  ⌃{itemIndex + 1}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </>,
    document.body
  )
}
