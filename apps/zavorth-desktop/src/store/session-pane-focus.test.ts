import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { paneMirror } from '@/app/chat/pane-mirror'
import * as layoutModel from '@/components/pane-shell/tree/model'
import * as layoutTreeStore from '@/components/pane-shell/tree/store'
import { registry } from '@/contrib/registry'
import { applyDesktopOverlay } from '@/store/profile-share'
import * as sessionStore from '@/store/session'
import * as sessionStatesStore from '@/store/session-states'

describe('SessionPaneFocusCoordinator', () => {
  const TARGET_PANE_IDENTIFIER = 'session-tile:canonical-chat'

  beforeAll(() => {
    const unregisterWorkspace = registry.register({
      area: 'panes',
      data: { placement: 'main', uncloseable: true },
      id: 'workspace',
      render: () => null,
      title: 'Chat'
    })

    layoutTreeStore.watchContributedPanes()
    paneMirror({
      source: sessionStatesStore.$sessionTiles,
      key: tile => tile.storedSessionId,
      prefix: 'session-tile',
      dir: () => 'center',
      minWidth: '20rem',
      title: id => id,
      render: () => null,
      close: sessionStatesStore.closeSessionTile
    })()

    return unregisterWorkspace
  })

  function purgeActiveState(): void {
    sessionStatesStore.discardSessionTile('canonical-chat')
    layoutTreeStore.$layoutTree.set(null)
    layoutTreeStore.$activeTreeGroup.set(null)
    layoutTreeStore.$activePresetId.set('default')
    sessionStore.$selectedStoredSessionId.set(null)
    sessionStore.$lastReadAtBySessionId.set({})
    window.localStorage.clear()
  }

  function initializeFixture() {
    layoutTreeStore.declareDefaultTree(
      layoutModel.group(['workspace'], { active: 'workspace', id: 'main-group' })
    )
    sessionStore.$selectedStoredSessionId.set('previous-chat')

    const ownerScopeConfig = {
      ownerRoute: { connectionId: 'remote-alpha', mode: 'remote' as const, profile: 'writer' },
      workspaceMode: 'bots' as const,
      workspaceOwnerKey: 'remote-alpha::writer',
      workspaceTabTitle: 'Agent Workplace'
    }

    sessionStatesStore.openSessionTile('canonical-chat', 'center', 'workspace', undefined, ownerScopeConfig)
    return { ownerScopeConfig }
  }

  let fixture: ReturnType<typeof initializeFixture>

  beforeEach(() => {
    purgeActiveState()
    fixture = initializeFixture()
    expect(layoutModel.findGroupOfPane(layoutTreeStore.$layoutTree.get()!, 'workspace')?.id).toBe('main-group')
    expect(sessionStatesStore.$sessionTiles.get().map(t => t.storedSessionId)).toEqual(['canonical-chat'])
  })

  afterEach(purgeActiveState)

  it('re-adopts saved workspace session tiles when layout tree is substituted by profile overlay', () => {
    const { ownerScopeConfig } = fixture
    const persistedTiles = sessionStatesStore.$sessionTiles.get()

    applyDesktopOverlay('imported-profile', {
      version: 1,
      layoutTree: layoutModel.group(['workspace'], { active: 'workspace', id: 'imported-main-group' })
    })

    expect(layoutModel.findGroupOfPane(layoutTreeStore.$layoutTree.get()!, TARGET_PANE_IDENTIFIER)).toBeNull()

    const focusedId = sessionStatesStore.focusWorkspaceOwnerSessionTile(
      ownerScopeConfig.workspaceOwnerKey,
      undefined,
      ['canonical-chat']
    )

    expect(focusedId).toBe('canonical-chat')
    expect(layoutTreeStore.isPaneVisible(TARGET_PANE_IDENTIFIER)).toBe(true)
    expect(layoutTreeStore.$activeTreeGroup.get()).toBe('imported-main-group')
    expect(sessionStatesStore.$sessionTiles.get()).toEqual(persistedTiles)
    expect(sessionStatesStore.sessionTileOwnerRoute('canonical-chat')).toEqual(ownerScopeConfig.ownerRoute)
  })

  it('detects placement misses cleanly when layout structure cannot locate target session tab', () => {
    const { ownerScopeConfig } = fixture
    layoutTreeStore.$layoutTree.set(null)

    expect(sessionStatesStore.focusOpenSession('canonical-chat', ownerScopeConfig)).toBeNull()
    expect(
      sessionStatesStore.focusWorkspaceOwnerSessionTile(ownerScopeConfig.workspaceOwnerKey, undefined, ['canonical-chat'])
    ).toBeNull()
    expect(sessionStore.$selectedStoredSessionId.get()).toBe('previous-chat')
    expect(sessionStatesStore.$sessionTiles.get().map(t => t.storedSessionId)).toEqual(['canonical-chat'])
  })
})
