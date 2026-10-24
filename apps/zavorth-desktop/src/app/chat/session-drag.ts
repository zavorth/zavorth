import type { PointerEvent as ReactPointerEvent } from 'react'

import { queryAllVisible } from '@/components/pane-shell/pane-visibility'
import {
  rectContains,
  slotBefore,
  snapshotStrips,
  snapshotZones,
  startDragSession,
  type StripSnapshot,
  subZonePosition
} from '@/components/pane-shell/tree/renderer/drag-session'
import { $treeDragging, type DropHint, revealTreePane, SESSION_TILE_DRAG } from '@/components/pane-shell/tree/store'
import type { EngineZone, ZoneRect } from '@/components/pane-shell/tree/zones-engine'
import { openSessionTile, type TileDock } from '@/store/session-states'

import { requestComposerInsertRefs } from './composer/focus'
import { type SessionDragPayload, sessionInlineRef, sessionLabel } from './composer/inline-refs'
import { tileZoneHost } from './tile-zone-host'

interface SurfaceSnapshot {
  anchor: string
  composerTarget: string
  rect: ZoneRect
}

const snapRect = (element: HTMLElement): ZoneRect => {
  const bounding = element.getBoundingClientRect()
  return {
    bottom: bounding.bottom,
    left: bounding.left,
    right: bounding.right,
    top: bounding.top
  }
}

function snapshotSurfaces(): SurfaceSnapshot[] {
  return queryAllVisible('[data-session-anchor]').map(element => ({
    anchor: element.dataset.sessionAnchor || 'workspace',
    composerTarget: element.dataset.composerTarget || 'main',
    rect: snapRect(element)
  }))
}

export function startSessionDrag(
  payload: SessionDragPayload,
  event: ReactPointerEvent<HTMLElement>,
  options?: { onTap?: () => void }
) {
  let trackedZones: EngineZone[] = []
  let trackedStrips: StripSnapshot[] = []
  let trackedSurfaces: SurfaceSnapshot[] = []
  let trackedComposers: ZoneRect[] = []
  let zoneHostRegistry = new Map<string, ReturnType<typeof tileZoneHost>>()

  let splitTarget: { anchor: string; before?: string | null; pos: TileDock } | null = null
  let linkTarget: string | null = null

  const dragSourceElement = event.currentTarget
  const originalSourceOpacity = dragSourceElement?.style.opacity ?? ''

  startDragSession(event, {
    ghost: { label: sessionLabel(payload) },
    onTap: options?.onTap,

    onEngage() {
      trackedZones = snapshotZones()
      trackedStrips = snapshotStrips()
      trackedSurfaces = snapshotSurfaces()
      trackedComposers = queryAllVisible('[data-slot="composer-root"]').map(snapRect)
      zoneHostRegistry = new Map(trackedZones.map(zone => [zone.id, tileZoneHost(zone.id)]))
      dragSourceElement?.style.setProperty('opacity', '0.45')
      $treeDragging.set(SESSION_TILE_DRAG)
    },

    onEnd() {
      if (dragSourceElement) {
        dragSourceElement.style.opacity = originalSourceOpacity
      }
    },

    resolveMove(clientX, clientY): DropHint | null {
      const activeZone = trackedZones.find(zone => rectContains(zone.rect, clientX, clientY))
      const targetHost = activeZone ? zoneHostRegistry.get(activeZone.id) : null

      if (!activeZone || !targetHost) {
        splitTarget = null
        linkTarget = null
        return null
      }

      const matchingStrip = trackedStrips.find(
        strip => strip.groupId === activeZone.id && rectContains(strip.rect, clientX, clientY)
      )

      if (matchingStrip) {
        const stackResolution = slotBefore(matchingStrip.slots, clientX, `session-tile:${payload.id}`)
        splitTarget = { anchor: targetHost.pane, before: stackResolution.before, pos: 'center' }
        linkTarget = null

        return {
          groupId: activeZone.id,
          groupIds: [activeZone.id],
          kind: 'group',
          pos: 'center',
          stack: stackResolution
        }
      }

      const isOverComposer = trackedComposers.some(rect => rectContains(rect, clientX, clientY))
      const dockPosition = isOverComposer
        ? 'center'
        : subZonePosition(trackedZones, activeZone.id, clientX, clientY)
      const surfaceMatch = trackedSurfaces.find(surface => rectContains(surface.rect, clientX, clientY))

      if (dockPosition === 'center' && targetHost.chat) {
        splitTarget = null
        linkTarget = surfaceMatch?.composerTarget ?? 'main'
      } else if (dockPosition === 'center') {
        splitTarget = { anchor: targetHost.pane, pos: 'center' }
        linkTarget = null
      } else {
        splitTarget = { anchor: surfaceMatch?.anchor ?? targetHost.pane, pos: dockPosition }
        linkTarget = null
      }

      return {
        groupId: activeZone.id,
        groupIds: [activeZone.id],
        kind: 'group',
        pos: dockPosition
      }
    },

    onCommit() {
      if (splitTarget) {
        openSessionTile(payload.id, splitTarget.pos, splitTarget.anchor, splitTarget.before)
        revealTreePane(`session-tile:${payload.id}`)
      } else if (linkTarget) {
        requestComposerInsertRefs([sessionInlineRef(payload)], { target: linkTarget })
      }
    }
  })
}
