import type { Contribution } from '@/contrib/types'
import { effectiveTabStripMode } from '@/store/tabstrip-prefs'

import type { TabStripMode } from '../model'

import { paneChrome } from './track-model'

export interface StripPane {
  collapsePane: boolean
  placement?: string
  uncloseable?: boolean
}

export interface StripZone {
  headerVeto?: boolean
  mode?: TabStripMode
  shown: readonly StripPane[]
  siblingMainZone?: boolean
}

function isPaneStrandedWithoutStrip(shownPanes: readonly StripPane[]): boolean {
  if (shownPanes.length !== 1) {
    return false
  }

  const [solePane] = shownPanes
  return solePane.collapsePane || (!solePane.uncloseable && solePane.placement === 'main')
}

export function resolveTabStripVisible(zone: StripZone): boolean {
  if (zone.shown.length === 0) {
    return false
  }

  if (zone.headerVeto) {
    return false
  }

  if (isPaneStrandedWithoutStrip(zone.shown)) {
    return true
  }

  if (zone.mode) {
    return zone.mode === 'always'
  }

  if (zone.shown.length > 1) {
    return true
  }

  return Boolean(zone.siblingMainZone) && zone.shown.some(pane => pane.placement === 'main')
}

export function tabStripVisibleForZone(zone: {
  active: string
  isCollapsePane: (id: string) => boolean
  mode: TabStripMode | undefined
  paneFor: (id: string) => Contribution | undefined
  shown: readonly string[]
  siblingMainZone: boolean
}): boolean {
  return resolveTabStripVisible({
    headerVeto: paneChrome(zone.paneFor(zone.active)).headerVeto,
    mode: effectiveTabStripMode(zone.mode),
    siblingMainZone: zone.siblingMainZone,
    shown: zone.shown.map(id => {
      const chrome = paneChrome(zone.paneFor(id))
      return {
        collapsePane: zone.isCollapsePane(id),
        placement: chrome.placement,
        uncloseable: chrome.uncloseable
      }
    })
  })
}
