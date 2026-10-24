/**
 * Test suite: SessionUnreadTile
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, describe, expect, it } from 'vitest'

import * as model from '@/components/pane-shell/tree/model'
import * as tree from '@/components/pane-shell/tree/store'
import { registry } from '@/contrib/registry'
import { createClientSessionState } from '@/lib/chat-runtime'

import * as session from './session'
import * as states from './session-states'


describe('completed-unread dot follows the focused session', () => {
  const disposers: (() => void)[] = []

  afterEach(() => {
    while (disposers.length > 0) {
      disposers.pop()?.()
    }
  })

  async function setup() {
    tree.$layoutTree.set(null)
    tree.$activeTreeGroup.set(null)

    for (const id of ['workspace', 'session-tile:tiled']) {
      disposers.push(
        registry.register({
          area: 'panes',
          data: id === 'workspace' ? { placement: 'main', uncloseable: true } : { placement: 'main' },
          id,
          render: () => null,
          title: id
        })
      )
    }

    tree.declareDefaultTree(
      model.split('row', [
        model.group(['workspace'], { active: 'workspace', id: 'grp-main' }),
        model.group(['session-tile:tiled'], { active: 'session-tile:tiled', id: 'grp-tile' })
      ])
    )

    session.$unreadFinishedSessionIds.set([])
    session.$selectedStoredSessionId.set('primary')

    const finishTurn = (storedSessionId: string) => {
      const working = { ...createClientSessionState(null), busy: true, storedSessionId }
      states.publishSessionState(`rt-${storedSessionId}`, working)
      states.publishSessionState(`rt-${storedSessionId}`, { ...working, busy: false })
    }

    return { finishTurn, session, tree }
  }

  it('clears the dot when an already-open tile is fronted', async () => {
    const { finishTurn, session, tree } = await setup()

    tree.noteActiveTreeGroup('grp-main')
    finishTurn('tiled')
    expect(session.$unreadFinishedSessionIds.get()).toEqual(['tiled'])

    tree.noteActiveTreeGroup('grp-tile')
    expect(session.$unreadFinishedSessionIds.get()).toEqual([])
  })

  it('never marks a tile that finishes while it is the focused one', async () => {
    const { finishTurn, session, tree } = await setup()

    tree.noteActiveTreeGroup('grp-tile')
    finishTurn('tiled')

    expect(session.$unreadFinishedSessionIds.get()).toEqual([])
  })

  it('marks the primary session when a tile has focus', async () => {
    const { finishTurn, session, tree } = await setup()

    tree.noteActiveTreeGroup('grp-tile')
    finishTurn('primary')

    expect(session.$unreadFinishedSessionIds.get()).toEqual(['primary'])
  })
})
