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

function createTestPreviewTarget(filePath: string): PreviewTarget {
  return {
    kind: 'file',
    label: filePath,
    path: filePath,
    previewKind: 'text',
    source: filePath,
    url: `file://${filePath}`
  }
}

function establishActiveSessionScope() {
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

describe('closeActiveTab Coordinator', () => {
  it('delegates closure to focused zone hierarchy without hijacking preview tab state', () => {
    openPreview(createTestPreviewTarget('/work/notes.md'), 'manual')
    closeFocusedToolTab.mockReturnValue(true)

    expect($previewTabs.get()).toHaveLength(1)
    expect(closeActiveTab()).toBe(true)
    expect($previewTabs.get()).toHaveLength(1)
  })
})

describe('closeWorkspaceTab Coordinator', () => {
  it('promotes the subsequent stacked session into the primary workspace slot', () => {
    establishActiveSessionScope()
    nextSessionTileForWorkspace.mockReturnValue('stored-b')
    const loadSessionMock = vi.fn()

    expect(closeWorkspaceTab(loadSessionMock)).toBe(true)
    expect(closeSessionTile).toHaveBeenCalledWith('stored-b')
    expect(loadSessionMock).toHaveBeenCalledWith('stored-b')
    expect(requestFreshSession).not.toHaveBeenCalled()
  })

  it('resets a solitary active workspace session to a fresh conversation draft', () => {
    establishActiveSessionScope()

    expect(closeWorkspaceTab(vi.fn())).toBe(true)
    expect(requestFreshSession).toHaveBeenCalledTimes(1)
  })

  it('clears active workspace session when loader callback is omitted', () => {
    establishActiveSessionScope()

    expect(closeWorkspaceTab()).toBe(true)
    expect(requestFreshSession).toHaveBeenCalledTimes(1)
  })

  it('returns false when invoked on an already blank draft', () => {
    expect(closeWorkspaceTab(vi.fn())).toBe(false)
    expect(requestFreshSession).not.toHaveBeenCalled()
  })

  it('ignores workspace tab closure when rendering full-page overlays', () => {
    establishActiveSessionScope()
    $workspaceIsPage.set(true)

    expect(closeWorkspaceTab(vi.fn())).toBe(false)
    expect(requestFreshSession).not.toHaveBeenCalled()
  })

  it('cascades to workspace closure when terminal and pane tabs yield', () => {
    establishActiveSessionScope()

    expect(closeActiveTab(vi.fn())).toBe(true)
    expect(requestFreshSession).toHaveBeenCalledTimes(1)
  })

  it('allows focused tool panels to intercept tab closure before touching workspace', () => {
    establishActiveSessionScope()
    closeFocusedToolTab.mockReturnValue(true)

    expect(closeActiveTab(vi.fn())).toBe(true)
    expect(requestFreshSession).not.toHaveBeenCalled()
  })
})
