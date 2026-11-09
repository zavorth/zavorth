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
    before?: null | string
    cwd?: null | string
    profile?: string
    route?: AgentProfileRoute | null
  }
) => void

export interface NewSessionPlacement {
  anchor: string
  before?: null | string
  cwd?: null | string
  dir: TileDock
  profile?: string
  route?: AgentProfileRoute | null
}

const resolveBoundingZoneRect = (element: HTMLElement): ZoneRect => {
  const bounds = element.getBoundingClientRect()
  return { bottom: bounds.bottom, left: bounds.left, right: bounds.right, top: bounds.top }
}

interface SurfaceSnapshot {
  anchor: string
  rect: ZoneRect
}

function captureVisibleSurfaces(): SurfaceSnapshot[] {
  return queryAllVisible('[data-session-anchor]').map(node => ({
    anchor: node.dataset.sessionAnchor || 'workspace',
    rect: resolveBoundingZoneRect(node)
  }))
}

export function startNewSessionDrag(
  onCreate: (placement: NewSessionPlacement) => void,
  event: ReactPointerEvent<HTMLElement>,
  opts?: {
    cwd?: null | string
    label?: string
    profile?: string
    route?: AgentProfileRoute | null
    onTap?: () => void
  }
) {
  let activeZones: EngineZone[] = []
  let activeStrips: StripSnapshot[] = []
  let activeSurfaces: SurfaceSnapshot[] = []
  let composerBounds: ZoneRect[] = []
  let zoneHostMap = new Map<string, { chat: boolean; pane: string }>()

  let targetPlacement: NewSessionPlacement | null = null

  const dragSource = event.currentTarget
  const originalOpacity = dragSource?.style.opacity ?? ''

  startDragSession(event, {
    ghost: { label: opts?.label || translateNow('sidebar.nav.new-session') },
    onTap: opts?.onTap,

    onEngage() {
      activeZones = snapshotZones()
      activeStrips = snapshotStrips()
      activeSurfaces = captureVisibleSurfaces()
      composerBounds = queryAllVisible('[data-slot="composer-root"]').map(resolveBoundingZoneRect)
      zoneHostMap = new Map(
        activeZones.flatMap(z => {
          const host = tileZoneHost(z.id)
          return host ? [[z.id, host]] : []
        })
      )
      dragSource?.style.setProperty('opacity', '0.45')
      $treeDragging.set(NEW_SESSION_DRAG)
    },

    onEnd() {
      if (dragSource) {
        dragSource.style.opacity = originalOpacity
      }
    },

    resolveMove(x, y): DropHint | null {
      const zone = activeZones.find(z => rectContains(z.rect, x, y))
      const host = zone ? zoneHostMap.get(zone.id) : null

      if (!zone || !host) {
        targetPlacement = null
        return null
      }

      const strip = activeStrips.find(s => s.groupId === zone.id && rectContains(s.rect, x, y))
      if (strip) {
        const stack = slotBefore(strip.slots, x)
        targetPlacement = {
          anchor: host.pane,
          before: stack.before,
          cwd: opts?.cwd,
          dir: 'center',
          profile: opts?.profile,
          route: opts?.route
        }
        return { groupId: zone.id, groupIds: [zone.id], kind: 'group', pos: 'center', stack }
      }

      const surface = activeSurfaces.find(s => rectContains(s.rect, x, y))
      const anchor = surface?.anchor ?? host.pane
      const position = composerBounds.some(rect => rectContains(rect, x, y))
        ? 'center'
        : subZonePosition(activeZones, zone.id, x, y)

      targetPlacement = {
        anchor,
        cwd: opts?.cwd,
        dir: position,
        profile: opts?.profile,
        route: opts?.route
      }

      return { groupId: zone.id, groupIds: [zone.id], kind: 'group', pos: position }
    },

    onCommit() {
      if (targetPlacement) {
        onCreate(targetPlacement)
      }
    }
  })
}

export function startNewProjectDrag(
  onArm: (placement: NewSessionPlacement | null) => void,
  event: ReactPointerEvent<HTMLElement>,
  opts?: { onTap?: () => void }
) {
  let activeZones: EngineZone[] = []
  let activeStrips: StripSnapshot[] = []
  let activeSurfaces: SurfaceSnapshot[] = []
  let composerBounds: ZoneRect[] = []
  let zoneHostMap = new Map<string, { chat: boolean; pane: string }>()

  let targetPlacement: NewSessionPlacement | null = null

  const dragSource = event.currentTarget
  const originalOpacity = dragSource?.style.opacity ?? ''

  startDragSession(event, {
    ghost: { label: translateNow('sidebar.projects.newButton') },
    onTap: opts?.onTap,

    onEngage() {
      activeZones = snapshotZones()
      activeStrips = snapshotStrips()
      activeSurfaces = captureVisibleSurfaces()
      composerBounds = queryAllVisible('[data-slot="composer-root"]').map(resolveBoundingZoneRect)
      zoneHostMap = new Map(
        activeZones.flatMap(z => {
          const host = tileZoneHost(z.id)
          return host ? [[z.id, host]] : []
        })
      )
      dragSource?.style.setProperty('opacity', '0.45')
      $treeDragging.set(NEW_SESSION_DRAG)
    },

    onEnd() {
      if (dragSource) {
        dragSource.style.opacity = originalOpacity
      }

      if (!targetPlacement) {
        onArm(null)
      }
    },

    resolveMove(x, y): DropHint | null {
      const zone = activeZones.find(z => rectContains(z.rect, x, y))
      const host = zone ? zoneHostMap.get(zone.id) : null

      if (!zone || !host) {
        targetPlacement = null
        return null
      }

      const strip = activeStrips.find(s => s.groupId === zone.id && rectContains(s.rect, x, y))
      if (strip) {
        const stack = slotBefore(strip.slots, x)
        targetPlacement = { anchor: host.pane, before: stack.before, dir: 'center' }
        return { groupId: zone.id, groupIds: [zone.id], kind: 'group', pos: 'center', stack }
      }

      const surface = activeSurfaces.find(s => rectContains(s.rect, x, y))
      const anchor = surface?.anchor ?? host.pane
      const position = composerBounds.some(rect => rectContains(rect, x, y))
        ? 'center'
        : subZonePosition(activeZones, zone.id, x, y)

      targetPlacement = { anchor, dir: position }
      return { groupId: zone.id, groupIds: [zone.id], kind: 'group', pos: position }
    },

    onCommit() {
      if (targetPlacement) {
        onArm(targetPlacement)
        opts?.onTap?.()
      }
    }
  })
}
