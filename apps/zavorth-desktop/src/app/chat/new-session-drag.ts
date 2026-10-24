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
import { $treeDragging, type DropHint, NEW_SESSION_DRAG } from '@/components/pane-shell/tree/store'
import type { EngineZone, ZoneRect } from '@/components/pane-shell/tree/zones-engine'
import { translateNow } from '@/i18n'
import type { AgentProfileRoute } from '@/store/profile'
import type { TileDock } from '@/store/session-states'

import { tileZoneHost } from './tile-zone-host'

export type NewSessionSplitHandler = (
  dir: TileDock,
  opts?: {
    anchor?: string
    before?: string | null
    cwd?: string | null
    profile?: string
    route?: AgentProfileRoute | null
  }
) => void

export interface NewSessionPlacement {
  anchor: string
  before?: string | null
  cwd?: string | null
  dir: TileDock
  profile?: string
  route?: AgentProfileRoute | null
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

interface SurfaceSnapshot {
  anchor: string
  rect: ZoneRect
}

function snapshotSurfaces(): SurfaceSnapshot[] {
  return queryAllVisible('[data-session-anchor]').map(element => ({
    anchor: element.dataset.sessionAnchor || 'workspace',
    rect: snapRect(element)
  }))
}

export function startNewSessionDrag(
  onCreate: (placement: NewSessionPlacement) => void,
  event: ReactPointerEvent<HTMLElement>,
  options?: {
    cwd?: string | null
    label?: string
    profile?: string
    route?: AgentProfileRoute | null
    onTap?: () => void
  }
) {
  let trackedZones: EngineZone[] = []
  let trackedStrips: StripSnapshot[] = []
  let trackedSurfaces: SurfaceSnapshot[] = []
  let trackedComposers: ZoneRect[] = []
  let zoneHostRegistry = new Map<string, { chat: boolean; pane: string }>()

  let targetPlacement: NewSessionPlacement | null = null

  const dragSourceElement = event.currentTarget
  const originalSourceOpacity = dragSourceElement?.style.opacity ?? ''

  startDragSession(event, {
    ghost: { label: options?.label || translateNow('sidebar.nav.new-session') },
    onTap: options?.onTap,

    onEngage() {
      trackedZones = snapshotZones()
      trackedStrips = snapshotStrips()
      trackedSurfaces = snapshotSurfaces()
      trackedComposers = queryAllVisible('[data-slot="composer-root"]').map(snapRect)
      zoneHostRegistry = new Map(
        trackedZones.flatMap(zone => {
          const host = tileZoneHost(zone.id)
          return host ? [[zone.id, host]] : []
        })
      )
      dragSourceElement?.style.setProperty('opacity', '0.45')
      $treeDragging.set(NEW_SESSION_DRAG)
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
        targetPlacement = null
        return null
      }

      const matchingStrip = trackedStrips.find(
        strip => strip.groupId === activeZone.id && rectContains(strip.rect, clientX, clientY)
      )

      if (matchingStrip) {
        const stackResolution = slotBefore(matchingStrip.slots, clientX)
        targetPlacement = {
          anchor: targetHost.pane,
          before: stackResolution.before,
          cwd: options?.cwd,
          dir: 'center',
          profile: options?.profile,
          route: options?.route
        }

        return {
          groupId: activeZone.id,
          groupIds: [activeZone.id],
          kind: 'group',
          pos: 'center',
          stack: stackResolution
        }
      }

      const surfaceMatch = trackedSurfaces.find(surface => rectContains(surface.rect, clientX, clientY))
      const resolvedAnchor = surfaceMatch?.anchor ?? targetHost.pane
      const isOverComposer = trackedComposers.some(rect => rectContains(rect, clientX, clientY))
      const dockPosition = isOverComposer
        ? 'center'
        : subZonePosition(trackedZones, activeZone.id, clientX, clientY)

      targetPlacement = {
        anchor: resolvedAnchor,
        cwd: options?.cwd,
        dir: dockPosition === 'center' ? 'center' : dockPosition,
        profile: options?.profile,
        route: options?.route
      }

      return {
        groupId: activeZone.id,
        groupIds: [activeZone.id],
        kind: 'group',
        pos: dockPosition
      }
    },

    onCommit() {
      if (!targetPlacement) {
        return
      }

      onCreate(targetPlacement)
    }
  })
}

export function startNewProjectDrag(
  onArm: (placement: NewSessionPlacement | null) => void,
  event: ReactPointerEvent<HTMLElement>,
  options?: { onTap?: () => void }
) {
  let trackedZones: EngineZone[] = []
  let trackedStrips: StripSnapshot[] = []
  let trackedSurfaces: SurfaceSnapshot[] = []
  let trackedComposers: ZoneRect[] = []
  let zoneHostRegistry = new Map<string, { chat: boolean; pane: string }>()

  let targetPlacement: NewSessionPlacement | null = null

  const dragSourceElement = event.currentTarget
  const originalSourceOpacity = dragSourceElement?.style.opacity ?? ''

  startDragSession(event, {
    ghost: { label: translateNow('sidebar.projects.newButton') },
    onTap: options?.onTap,

    onEngage() {
      trackedZones = snapshotZones()
      trackedStrips = snapshotStrips()
      trackedSurfaces = snapshotSurfaces()
      trackedComposers = queryAllVisible('[data-slot="composer-root"]').map(snapRect)
      zoneHostRegistry = new Map(
        trackedZones.flatMap(zone => {
          const host = tileZoneHost(zone.id)
          return host ? [[zone.id, host]] : []
        })
      )
      dragSourceElement?.style.setProperty('opacity', '0.45')
      $treeDragging.set(NEW_SESSION_DRAG)
    },

    onEnd() {
      if (dragSourceElement) {
        dragSourceElement.style.opacity = originalSourceOpacity
      }

      if (!targetPlacement) {
        onArm(null)
      }
    },

    resolveMove(clientX, clientY): DropHint | null {
      const activeZone = trackedZones.find(zone => rectContains(zone.rect, clientX, clientY))
      const targetHost = activeZone ? zoneHostRegistry.get(activeZone.id) : null

      if (!activeZone || !targetHost) {
        targetPlacement = null
        return null
      }

      const matchingStrip = trackedStrips.find(
        strip => strip.groupId === activeZone.id && rectContains(strip.rect, clientX, clientY)
      )

      if (matchingStrip) {
        const stackResolution = slotBefore(matchingStrip.slots, clientX)
        targetPlacement = { anchor: targetHost.pane, before: stackResolution.before, dir: 'center' }

        return {
          groupId: activeZone.id,
          groupIds: [activeZone.id],
          kind: 'group',
          pos: 'center',
          stack: stackResolution
        }
      }

      const surfaceMatch = trackedSurfaces.find(surface => rectContains(surface.rect, clientX, clientY))
      const resolvedAnchor = surfaceMatch?.anchor ?? targetHost.pane
      const isOverComposer = trackedComposers.some(rect => rectContains(rect, clientX, clientY))
      const dockPosition = isOverComposer
        ? 'center'
        : subZonePosition(trackedZones, activeZone.id, clientX, clientY)

      targetPlacement = {
        anchor: resolvedAnchor,
        dir: dockPosition === 'center' ? 'center' : dockPosition
      }

      return {
        groupId: activeZone.id,
        groupIds: [activeZone.id],
        kind: 'group',
        pos: dockPosition
      }
    },

    onCommit() {
      if (!targetPlacement) {
        return
      }

      onArm(targetPlacement)
      options?.onTap?.()
    }
  })
}
