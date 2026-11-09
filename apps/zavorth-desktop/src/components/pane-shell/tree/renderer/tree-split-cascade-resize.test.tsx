import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registry } from '@/contrib/registry'
import { $paneStates } from '@/store/panes'
import { group, split, type SplitNode } from '../model'
import { $hiddenTreePanes, $layoutTree, markCollapsePane, setTreeGroupMinimized } from '../store'
import { TreeSplit } from './tree-split'

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const activeDisposers: (() => void)[] = []

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
  vi.stubGlobal('CSS', { ...globalThis.CSS, escape: (val: string) => val })
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => undefined
  Element.prototype.releasePointerCapture ??= () => undefined
})

beforeEach(() => {
  window.localStorage.clear()
  $hiddenTreePanes.set(new Set())
  $paneStates.set({})

  activeDisposers.push(
    registry.register({ area: 'panes', data: { placement: 'main' }, id: 'chat', render: () => null, title: 'Chat' }),
    registry.register({
      area: 'panes',
      data: { placement: 'main', width: '100px' },
      id: 'cron',
      render: () => null,
      title: 'Cron'
    }),
    registry.register({
      area: 'panes',
      data: { placement: 'main' },
      id: 'browser',
      render: () => null,
      title: 'Browser'
    })
  )
})

afterEach(() => {
  cleanup()
  $layoutTree.set(null)
  $paneStates.set({})
  activeDisposers.splice(0).forEach(dispose => dispose())
})

function createMockRect(width: number): DOMRect {
  return {
    bottom: 600,
    height: 600,
    left: 0,
    right: width,
    toJSON: () => ({}),
    top: 0,
    width,
    x: 0,
    y: 0
  } as DOMRect
}

function assignMockWidth(element: HTMLElement, width: number) {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => createMockRect(width)
  })
}

function assignMockHeight(element: HTMLElement, height: number) {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ ...createMockRect(1000), bottom: height, height })
  })
}

function getCurrentRootSplit(): SplitNode {
  const currentTree = $layoutTree.get()
  if (!currentTree || currentTree.type !== 'split') {
    throw new Error('Expected split root node in layout tree')
  }
  return currentTree
}

describe('TreeSplitCascadingResizeEngine', () => {
  it('cascades resizing overflow through adjacent constrained zones into flexible companions', () => {
    const layout = split(
      'row',
      [
        group(['chat'], { id: 'chat-zone' }),
        group(['cron'], { id: 'cron-zone' }),
        group(['browser'], { id: 'browser-zone' })
      ],
      [5, 1, 2],
      'root-row'
    )

    $layoutTree.set(layout)
    render(<TreeSplit node={layout} root rootRow />)

    const container = document.querySelector<HTMLElement>('[data-tree-split="root-row"]')!
    const [chatEl, cronEl, browserEl] = Array.from(container.children) as HTMLElement[]
    assignMockWidth(container, 800)
    assignMockWidth(chatEl, 500)
    assignMockWidth(cronEl, 100)
    assignMockWidth(browserEl, 200)
    assignMockWidth(document.querySelector<HTMLElement>('[data-tree-group="cron-zone"]')!, 100)

    const separatorHandle = document.querySelectorAll('[role="separator"]')[1]!
    fireEvent.pointerDown(separatorHandle, { button: 0, clientX: 600, pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerMove(window, { clientX: 300, pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerUp(window, { clientX: 300, pointerId: 1, pointerType: 'mouse' })

    expect($paneStates.get().cron?.widthOverride).toBe(80)
    expect(getCurrentRootSplit().weights).toEqual([2.2, 1, 5])
  })

  it('preserves minimized states of unrelated peripheral tools across cascade calculations', () => {
    markCollapsePane('terminal')
    activeDisposers.push(
      registry.register({
        area: 'panes',
        data: { maxWidth: '600px', minWidth: '160px', placement: 'right', width: '200px' },
        id: 'browser',
        render: () => null,
        title: 'Browser'
      }),
      registry.register({
        area: 'panes',
        data: { placement: 'bottom' },
        id: 'terminal',
        render: () => null,
        title: 'Terminal'
      })
    )

    const layout = split(
      'row',
      [
        group(['chat'], { id: 'chat-zone' }),
        group(['cron'], { id: 'cron-zone' }),
        group(['browser'], { id: 'browser-zone' }),
        group(['terminal'], { id: 'terminal-zone' })
      ],
      [5, 1, 2, 0.28],
      'root-row'
    )

    $layoutTree.set(layout)
    $paneStates.set({ browser: { open: true, widthOverride: 200 } })
    setTreeGroupMinimized('terminal-zone', true)

    render(<TreeSplit node={getCurrentRootSplit()} root rootRow />)

    const container = document.querySelector<HTMLElement>('[data-tree-split="root-row"]')!
    const [chatEl, cronEl, browserEl, terminalEl] = Array.from(container.children) as HTMLElement[]
    assignMockWidth(container, 828)
    assignMockWidth(chatEl, 500)
    assignMockWidth(cronEl, 100)
    assignMockWidth(browserEl, 200)
    assignMockWidth(terminalEl, 28)
    assignMockWidth(document.querySelector<HTMLElement>('[data-tree-group="cron-zone"]')!, 100)
    assignMockWidth(document.querySelector<HTMLElement>('[data-tree-group="browser-zone"]')!, 200)
    assignMockWidth(document.querySelector<HTMLElement>('[data-tree-group="terminal-zone"]')!, 28)

    const separatorHandle = document.querySelectorAll('[role="separator"]')[1]!
    fireEvent.pointerDown(separatorHandle, { button: 0, clientX: 600, pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerMove(window, { clientX: 300, pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerUp(window, { clientX: 300, pointerId: 1, pointerType: 'mouse' })

    expect($paneStates.get().cron?.widthOverride).toBe(80)
    expect($paneStates.get().browser?.widthOverride).toBe(500)
    expect(getCurrentRootSplit().weights[0]).toBeCloseTo(2.2)
    expect(getCurrentRootSplit().children[3]).toMatchObject({ id: 'terminal-zone', minimized: true })
  })

  it('restores sibling container flex layout without remnant style pinning when collapsing to rail', () => {
    markCollapsePane('terminal')
    activeDisposers.push(
      registry.register({
        area: 'panes',
        data: { height: '200px', placement: 'bottom' },
        id: 'terminal',
        render: () => null,
        title: 'Terminal'
      })
    )

    const layout = split(
      'column',
      [group(['chat'], { id: 'chat-zone' }), group(['terminal'], { id: 'terminal-zone' })],
      [1, 1],
      'root-column'
    )

    $layoutTree.set(layout)
    render(<TreeSplit node={layout} root />)

    const container = document.querySelector<HTMLElement>('[data-tree-split="root-column"]')!
    const [chatEl, terminalEl] = Array.from(container.children) as HTMLElement[]
    assignMockHeight(container, 800)
    assignMockHeight(chatEl, 600)
    assignMockHeight(terminalEl, 200)
    assignMockHeight(document.querySelector<HTMLElement>('[data-tree-group="terminal-zone"]')!, 200)

    const baselineChatFlex = chatEl.style.flex
    const verticalSash = document.querySelectorAll('[role="separator"]')[0]!
    fireEvent.pointerDown(verticalSash, { button: 0, clientY: 600, pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerMove(window, { clientY: 790, pointerId: 1, pointerType: 'mouse' })
    fireEvent.pointerUp(window, { clientY: 790, pointerId: 1, pointerType: 'mouse' })

    expect(getCurrentRootSplit().children[1]).toMatchObject({ id: 'terminal-zone', minimized: true })
    expect($paneStates.get().terminal?.heightOverride).toBeUndefined()
    expect(chatEl.style.flex).toBe(baselineChatFlex)
  })
})
