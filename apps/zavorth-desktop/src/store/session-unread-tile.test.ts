import { afterEach, describe, expect, it } from 'vitest'
import * as layoutModel from '@/components/pane-shell/tree/model'
import * as layoutTreeStore from '@/components/pane-shell/tree/store'
import { registry } from '@/contrib/registry'
import { createClientSessionState } from '@/lib/chat-runtime'
import * as sessionStore from './session'
import * as sessionStatesStore from './session-states'

describe('SessionUnreadTileTracker', () => {
  const activeDisposers: (() => void)[] = []

  afterEach(() => {
    while (activeDisposers.length > 0) {
      activeDisposers.pop()?.()
    }
  })

  async function assembleFixture() {
    layoutTreeStore.$layoutTree.set(null)
    layoutTreeStore.$activeTreeGroup.set(null)

    for (const paneId of ['workspace', 'session-tile:tiled']) {
      activeDisposers.push(
        registry.register({
          area: 'panes',
          data: paneId === 'workspace' ? { placement: 'main', uncloseable: true } : { placement: 'main' },
          id: paneId,
          render: () => null,
          title: paneId
        })
      )
    }

    layoutTreeStore.declareDefaultTree(
      layoutModel.split('row', [
        layoutModel.group(['workspace'], { active: 'workspace', id: 'group-primary' }),
        layoutModel.group(['session-tile:tiled'], { active: 'session-tile:tiled', id: 'group-tiled' })
      ])
    )

    sessionStore.$unreadFinishedSessionIds.set([])
    sessionStore.$selectedStoredSessionId.set('session-primary')

    const simulateTurnCompletion = (storedSessionId: string) => {
      const activeState = { ...createClientSessionState(null), busy: true, storedSessionId }
      sessionStatesStore.publishSessionState(`runtime-${storedSessionId}`, activeState)
      sessionStatesStore.publishSessionState(`runtime-${storedSessionId}`, { ...activeState, busy: false })
    }

    return { simulateTurnCompletion }
  }

  it('extinguishes unread badge indicator when user fronts an active tiled pane', async () => {
    const { simulateTurnCompletion } = await assembleFixture()

    layoutTreeStore.noteActiveTreeGroup('group-primary')
    simulateTurnCompletion('tiled')
    expect(sessionStore.$unreadFinishedSessionIds.get()).toEqual(['tiled'])

    layoutTreeStore.noteActiveTreeGroup('group-tiled')
    expect(sessionStore.$unreadFinishedSessionIds.get()).toEqual([])
  })

  it('prevents marking a tile as unread if it completes while actively focused', async () => {
    const { simulateTurnCompletion } = await assembleFixture()

    layoutTreeStore.noteActiveTreeGroup('group-tiled')
    simulateTurnCompletion('tiled')

    expect(sessionStore.$unreadFinishedSessionIds.get()).toEqual([])
  })

  it('flags the primary session as unread when background work completes while tiled pane holds focus', async () => {
    const { simulateTurnCompletion } = await assembleFixture()

    layoutTreeStore.noteActiveTreeGroup('group-tiled')
    simulateTurnCompletion('session-primary')

    expect(sessionStore.$unreadFinishedSessionIds.get()).toEqual(['session-primary'])
  })
})
