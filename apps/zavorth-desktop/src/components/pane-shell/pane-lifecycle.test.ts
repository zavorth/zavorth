import { describe, expect, it } from 'vitest'
import { emptyPaneLifecycleState, reconcilePaneLifecycle } from './pane-lifecycle'

const executeReconcile = (
  state: ReturnType<typeof emptyPaneLifecycleState>,
  activeId: string,
  paneIds: string[]
) => reconcilePaneLifecycle(state, { activeId, paneIds })

describe('ZoneLifecycleReconciliationService', () => {
  it('preserves recent hot hidden panes while parking older entries', () => {
    let state = emptyPaneLifecycleState()

    for (const step of ['a', 'b', 'c', 'd']) {
      state = executeReconcile(state, step, ['a', 'b', 'c', 'd'])
    }

    expect(state.entries).toMatchObject({
      a: { lifecycle: 'parked' },
      b: { lifecycle: 'hot-hidden' },
      c: { lifecycle: 'hot-hidden' },
      d: { lifecycle: 'visible' }
    })
  })

  it('tracks distinct recency clocks across separate zones', () => {
    const zoneA = executeReconcile(
      executeReconcile(emptyPaneLifecycleState(), 'a', ['a', 'b']),
      'b',
      ['a', 'b']
    )
    const zoneB = executeReconcile(emptyPaneLifecycleState(), 'x', ['x', 'y'])

    expect(zoneA.entries.a.lifecycle).toBe('hot-hidden')
    expect(zoneA.entries.b.lifecycle).toBe('visible')
    expect(zoneB.entries.x.lifecycle).toBe('visible')
    expect(zoneB.entries.y).toBeUndefined()
  })

  it('keeps explicitly marked keepAlive resources mounted outside normal cap', () => {
    let state = emptyPaneLifecycleState()
    const paneSet = ['terminal', 'a', 'b', 'c']

    const stepReconcile = (activeId: string) => {
      state = reconcilePaneLifecycle(state, {
        activeId,
        hotHiddenCap: 1,
        keepAlive: id => id === 'terminal',
        paneIds: paneSet
      })
    }

    stepReconcile('terminal')
    stepReconcile('a')
    stepReconcile('b')
    stepReconcile('c')

    expect(state.entries.terminal.lifecycle).toBe('hot-hidden')
    expect(state.entries.b.lifecycle).toBe('hot-hidden')
    expect(state.entries.a.lifecycle).toBe('parked')
  })

  it('drops evicted zones and reinstates parked zones upon reactivations', () => {
    let state = executeReconcile(emptyPaneLifecycleState(), 'a', ['a', 'b', 'c', 'd'])

    for (const active of ['b', 'c', 'd']) {
      state = executeReconcile(state, active, ['a', 'b', 'c', 'd'])
    }

    expect(state.entries.a.lifecycle).toBe('parked')

    state = executeReconcile(state, 'a', ['a', 'b', 'c'])

    expect(state.entries.a.lifecycle).toBe('visible')
    expect(state.entries.d).toBeUndefined()
  })
})
