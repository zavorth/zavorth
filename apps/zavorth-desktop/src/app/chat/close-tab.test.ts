/**
 * Test suite: CloseTab
 * Sovereign Zavorth Desktop Verification Contract
 */
import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const closeFocusedSessionTab = vi.fn(() => false)
const closeFocusedToolTab = vi.fn(() => false)
const nextSessionTileForWorkspace = vi.fn<() => null | string>(() => null)
const closeSessionTile = vi.fn()
const requestFreshSession = vi.fn()

vi.mock('@/components/pane-shell/tree/store', () => ({
  closeFocusedSessionTab: () => closeFocusedSessionTab(),
  closeFocusedToolTab: () => closeFocusedToolTab()
}))

vi.mock('@/store/session-states', () => ({
  closeSessionTile: (...args: unknown[]) => closeSessionTile(...args),
  nextSessionTileForWorkspace: () => nextSessionTileForWorkspace()
}))

vi.mock('@/store/profile', () => ({
  $showAllProfiles: atom(false),
  requestFreshSession: () => requestFreshSession(),
  setShowAllProfiles: () => {}
}))

import { $previewTabs, closeRightRail, openPreview, type PreviewTarget } from '@/store/preview'
import { $activeSessionId, $selectedStoredSessionId } from '@/store/session'

import { $workspaceIsPage } from '../routes'

import { closeActiveTab, closeWorkspaceTab } from './close-tab'

function fileTarget(path: string): PreviewTarget {
  return {
    kind: 'file',
    label: path,
    path,
    previewKind: 'text',
    source: path,
    url: `file://${path}`
  }
}

function loadedMainOnly() {
  $selectedStoredSessionId.set('stored-a')
  $activeSessionId.set('runtime-a')
}

beforeEach(() => {
  vi.stubGlobal('document', { activeElement: null })
  closeRightRail()
  window.localStorage.clear()
  $selectedStoredSessionId.set(null)
  $activeSessionId.set(null)
  $workspaceIsPage.set(false)
  closeFocusedSessionTab.mockReturnValue(false)
  closeFocusedToolTab.mockReturnValue(false)
  nextSessionTileForWorkspace.mockReturnValue(null)
  vi.clearAllMocks()
})

afterEach(() => {
  vi.unstubAllGlobals()
  closeRightRail()
  window.localStorage.clear()
})

describe('closeActiveTab', () => {
  it('leaves ⌘W to the zone rungs even with previews open', () => {
    openPreview(fileTarget('/work/notes.md'), 'manual')
    closeFocusedToolTab.mockReturnValue(true)

    expect($previewTabs.get()).toHaveLength(1)
    expect(closeActiveTab()).toBe(true)
    expect($previewTabs.get()).toHaveLength(1)
  })
})

describe('closeWorkspaceTab', () => {
  it('shifts the next stacked session into main', () => {
    loadedMainOnly()
    nextSessionTileForWorkspace.mockReturnValue('stored-b')
    const load = vi.fn()

    expect(closeWorkspaceTab(load)).toBe(true)
    expect(closeSessionTile).toHaveBeenCalledWith('stored-b')
    expect(load).toHaveBeenCalledWith('stored-b')
    expect(requestFreshSession).not.toHaveBeenCalled()
  })

  it('discards a lone loaded main to a fresh draft', () => {
    loadedMainOnly()

    expect(closeWorkspaceTab(vi.fn())).toBe(true)
    expect(requestFreshSession).toHaveBeenCalledTimes(1)
  })

  it('empties main even with no session loader wired', () => {
    loadedMainOnly()

    expect(closeWorkspaceTab()).toBe(true)
    expect(requestFreshSession).toHaveBeenCalledTimes(1)
  })

  it('maintains unchanged state on a blank draft — that IS the post-close state', () => {
    expect(closeWorkspaceTab(vi.fn())).toBe(false)
    expect(requestFreshSession).not.toHaveBeenCalled()
  })

  it('maintains unchanged state over a full-page view, which owns no chat tab', () => {
    loadedMainOnly()
    $workspaceIsPage.set(true)

    expect(closeWorkspaceTab(vi.fn())).toBe(false)
    expect(requestFreshSession).not.toHaveBeenCalled()
  })

  it('⌘W reaches it once the terminal and zone tabs pass', () => {
    loadedMainOnly()

    expect(closeActiveTab(vi.fn())).toBe(true)
    expect(requestFreshSession).toHaveBeenCalledTimes(1)
  })

  it('a focused tool panel (terminal / logs) claims ⌘W before main empties', () => {
    loadedMainOnly()
    closeFocusedToolTab.mockReturnValue(true)

    expect(closeActiveTab(vi.fn())).toBe(true)
    expect(requestFreshSession).not.toHaveBeenCalled()
  })
})
