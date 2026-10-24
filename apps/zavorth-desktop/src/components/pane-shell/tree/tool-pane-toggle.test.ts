/**
 * Test suite: ToolPaneToggle
 * Sovereign Zavorth Desktop Verification Contract
 */
import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { $terminalTakeover, setTerminalTakeover } from '@/app/right-sidebar/store'
import { registry } from '@/contrib/registry'

import { allPaneIds, group, split } from './model'
import {
  $dismissedPanes,
  $hiddenTreePanes,
  $layoutTree,
  activateTreePane,
  bindToolPaneCollapse,
  closeToolPane,
  isPaneVisible,
  revealTreePane,
  setTreeGroupTabStrip,
  togglePaneVisible
} from './store'


const disposers: (() => void)[] = []

function bindPaneCollapse(paneId: string, $open: ReturnType<typeof atom<boolean>>) {
  bindToolPaneCollapse(
    paneId,
    $open,
    () => $open.set(false),
    () => $open.set(true)
  )
}

beforeEach(() => {
  window.localStorage.clear()
  $dismissedPanes.set(new Set())
  $hiddenTreePanes.set(new Set())

  for (const [id, data] of [
    ['workspace', { placement: 'main', uncloseable: true }],
    ['files', { placement: 'right' }],
    ['review', { placement: 'right' }],
    ['terminal', { placement: 'bottom' }],
    ['logs', { placement: 'bottom' }]
  ] as const) {
    disposers.push(registry.register({ area: 'panes', data, id, render: () => null, title: id }))
  }
})

afterEach(() => {
  disposers.splice(0).forEach(dispose => dispose())
})

const toolZone = () => {
  const tree = $layoutTree.get()!

  const found =
    tree.type === 'split'
      ? tree.children.find(c => c.type === 'group' && (c.panes.includes('terminal') || c.panes.includes('logs')))
      : null

  return found as { active?: string; minimized?: boolean; panes: string[]; tabStrip?: string } | null
}

const stackTree = (options?: { active?: string; tabStrip?: 'always' | 'never' }) => {
  $layoutTree.set(
    split('column', [
      group(['workspace'], { active: 'workspace', id: 'grp-main' }),
      group(['terminal', 'logs'], {
        active: options?.active ?? 'terminal',
        tabStrip: options?.tabStrip,
        id: 'g-tools'
      })
    ])
  )
}

describe('binding a tool panel on boot', () => {
  it('does not front itself over the tab the persisted tree had active', () => {
    stackTree({ active: 'terminal' })

    const $terminal = atom(true)
    const $logs = atom(true)
    bindPaneCollapse('terminal', $terminal)
    bindPaneCollapse('logs', $logs)

    expect(toolZone()?.active).toBe('terminal')
  })

  it('leaves ⌃` able to collapse the zone straight after boot', () => {
    stackTree({ active: 'terminal' })

    const $terminal = atom(true)
    bindPaneCollapse('terminal', $terminal)
    bindPaneCollapse('logs', atom(true))

    $terminal.set(false)

    expect(toolZone()?.minimized).toBe(true)
    expect(isPaneVisible('terminal')).toBe(false)
  })

  it('still collapses a tool panel whose store says it is off', () => {
    stackTree()

    bindPaneCollapse('terminal', atom(false))

    expect(toolZone()?.minimized).toBe(true)
  })
})

describe('toggling the terminal while it is stacked with logs', () => {
  it('closes and reopens on every press', () => {
    stackTree({ active: 'terminal' })
    bindPaneCollapse('terminal', atom(true))
    bindPaneCollapse('logs', atom(true))

    togglePaneVisible('terminal')
    expect(isPaneVisible('terminal')).toBe(false)

    togglePaneVisible('terminal')
    expect(isPaneVisible('terminal')).toBe(true)
  })

  it('brings the terminal forward when logs holds the active tab', () => {
    stackTree({ active: 'logs' })
    bindPaneCollapse('terminal', atom(true))
    bindPaneCollapse('logs', atom(true))

    expect(isPaneVisible('terminal')).toBe(false)

    togglePaneVisible('terminal')

    expect(isPaneVisible('terminal')).toBe(true)
    expect(toolZone()?.minimized).toBeFalsy()
  })

  it('reopens after the terminal tab was closed outright', () => {
    stackTree()
    const $terminal = atom(true)
    bindPaneCollapse('terminal', $terminal)
    bindPaneCollapse('logs', atom(true))

    closeToolPane('terminal')
    expect(allPaneIds($layoutTree.get()!)).not.toContain('terminal')

    togglePaneVisible('terminal')

    expect(allPaneIds($layoutTree.get()!)).toContain('terminal')
    expect(isPaneVisible('terminal')).toBe(true)
  })
})

describe('collapsing the active terminal in a shared group with the workspace', () => {

  function focusGroup() {
    $layoutTree.set(group(['workspace', 'files', 'review', 'terminal'], { active: 'terminal', id: 'g-focus' }))
  }

  const focusActive = () => {
    const tree = $layoutTree.get()

    return tree?.type === 'group' ? tree.active : undefined
  }

  it('⌃` / the rail toggle lands on workspace, not review', () => {
    focusGroup()

    bindToolPaneCollapse(
      'terminal',
      $terminalTakeover,
      () => setTerminalTakeover(false),
      () => setTerminalTakeover(true)
    )

    setTerminalTakeover(true)
    expect($terminalTakeover.get()).toBe(true)
    expect(focusActive()).toBe('terminal')
    expect(isPaneVisible('terminal')).toBe(true)

    setTerminalTakeover(false)

    expect($terminalTakeover.get()).toBe(false)
    expect(isPaneVisible('terminal')).toBe(false)
    expect(focusActive()).toBe('workspace')
    expect(isPaneVisible('workspace')).toBe(true)
  })

  it('openNewSessionTile (+ / ⌘T): the new session tab fronts and the terminal tab goes hidden', () => {
    const stored = 'stored-1'
    const tilePaneId = `session-tile:${stored}`

    const dispose = registry.register({
      area: 'panes',
      data: { placement: 'main' },
      id: tilePaneId,
      render: () => null,
      title: 'new session'
    })

    disposers.push(dispose)

    $layoutTree.set(
      group(['workspace', 'files', 'review', 'terminal', tilePaneId], { active: 'terminal', id: 'g-focus' })
    )

    bindToolPaneCollapse(
      'terminal',
      $terminalTakeover,
      () => setTerminalTakeover(false),
      () => setTerminalTakeover(true)
    )

    setTerminalTakeover(true)
    expect(focusActive()).toBe('terminal')
    expect(isPaneVisible('terminal')).toBe(true)

    revealTreePane(tilePaneId)

    expect(focusActive()).toBe(tilePaneId)
    expect(isPaneVisible('terminal')).toBe(false)
    expect(isPaneVisible(tilePaneId)).toBe(true)
    expect($terminalTakeover.get()).toBe(true) // toggle store stays truthful
  })

  it('startFreshSessionDraft (⌘N): fronts the workspace and leaves the terminal open behind its tab', () => {
    focusGroup()

    bindToolPaneCollapse(
      'terminal',
      $terminalTakeover,
      () => setTerminalTakeover(false),
      () => setTerminalTakeover(true)
    )

    setTerminalTakeover(true)
    expect(focusActive()).toBe('terminal')

    revealTreePane('workspace')

    expect(focusActive()).toBe('workspace')
    expect(isPaneVisible('workspace')).toBe(true)
    expect(isPaneVisible('terminal')).toBe(false)
    expect($terminalTakeover.get()).toBe(true)
  })
})

describe('a terminal that owns its own zone (Default / Terminal deck / Quad)', () => {
  it('stays open and visible when a fresh chat fronts the workspace', () => {
    $layoutTree.set(
      split('row', [group(['workspace'], { id: 'grp-main' }), group(['terminal'], { id: 'grp-terminal' })], [3, 1])
    )

    bindToolPaneCollapse(
      'terminal',
      $terminalTakeover,
      () => setTerminalTakeover(false),
      () => setTerminalTakeover(true)
    )

    setTerminalTakeover(true)
    expect(isPaneVisible('terminal')).toBe(true)

    revealTreePane('workspace')

    expect(isPaneVisible('workspace')).toBe(true)
    expect(isPaneVisible('terminal')).toBe(true)
    expect($terminalTakeover.get()).toBe(true)
  })

  it('survives a restart with a clickable, mountable terminal tab', () => {
    $layoutTree.set(group(['workspace', 'files', 'review', 'terminal'], { active: 'terminal', id: 'g-focus' }))

    bindToolPaneCollapse(
      'terminal',
      $terminalTakeover,
      () => setTerminalTakeover(false),
      () => setTerminalTakeover(true)
    )

    setTerminalTakeover(true)
    revealTreePane('workspace')

    const persistedTakeover = $terminalTakeover.get()

    bindToolPaneCollapse(
      'terminal',
      $terminalTakeover,
      () => setTerminalTakeover(false),
      () => setTerminalTakeover(true)
    )

    expect(persistedTakeover).toBe(true)

    activateTreePane('g-focus', 'terminal')

    expect(isPaneVisible('terminal')).toBe(true)
    expect($terminalTakeover.get()).toBe(true)
  })
})

describe('a zone whose header the user hid', () => {
  it('keeps it hidden after a stacked sibling is closed and toggled back', () => {
    stackTree({ tabStrip: 'never' })
    bindPaneCollapse('terminal', atom(true))
    const $logs = atom(true)
    bindPaneCollapse('logs', $logs)

    setTreeGroupTabStrip('g-tools', 'never')

    closeToolPane('logs')
    expect(toolZone()?.tabStrip).toBe('never')

    $logs.set(true)

    expect(toolZone()?.panes).toContain('logs')
    expect(toolZone()?.tabStrip).toBe('never')
  })

  it('keeps it hidden when a closed pane is re-adopted into it', () => {
    stackTree()
    const $terminal = atom(true)
    bindPaneCollapse('terminal', $terminal)
    bindPaneCollapse('logs', atom(true))

    setTreeGroupTabStrip('g-tools', 'never')

    closeToolPane('terminal')
    $terminal.set(true)

    expect(toolZone()?.panes).toContain('terminal')
    expect(toolZone()?.tabStrip).toBe('never')
  })
})
