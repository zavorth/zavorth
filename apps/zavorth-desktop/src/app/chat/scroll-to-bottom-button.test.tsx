import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { clearAllPrompts, clearApprovalRequest, setApprovalRequest } from '@/store/prompts'
import { $activeSessionId } from '@/store/session'
import {
  onScrollToBottomRequest,
  publishThreadMessagesBelow,
  resetThreadScroll,
  setThreadAtBottom
} from '@/store/thread-scroll'

import { ComposerSurfaceProvider } from './composer/scope'
import { ScrollToBottomButton } from './scroll-to-bottom-button'

function establishSimulatedApprovalState() {
  $activeSessionId.set('sess-1')
  setApprovalRequest({ command: 'rm -rf /tmp/x', description: 'dangerous command', sessionId: 'sess-1' })
}

afterEach(() => {
  cleanup()
  clearAllPrompts()

  for (const sessionKey of ['sess-1', 'sess-a', 'sess-b', 'tile-runtime', 'surface-a', 'surface-b']) {
    resetThreadScroll(sessionKey)
  }

  $activeSessionId.set(null)
})

describe('ScrollToBottomButton Component', () => {
  it('isolates multi-surface panes using scoped surface identity context', () => {
    setThreadAtBottom(false, 'surface-a')
    publishThreadMessagesBelow(4, { paneVisible: true, sessionId: 'surface-a' })
    const surfaceOneListener = vi.fn()
    const surfaceTwoListener = vi.fn()
    const unsubscribeFirst = onScrollToBottomRequest(surfaceOneListener, 'surface-a')
    const unsubscribeSecond = onScrollToBottomRequest(surfaceTwoListener, 'surface-b')

    render(
      <>
        <ComposerSurfaceProvider value="surface-a">
          <ScrollToBottomButton sessionId={null} />
        </ComposerSurfaceProvider>
        <ComposerSurfaceProvider value="surface-b">
          <ScrollToBottomButton sessionId={null} />
        </ComposerSurfaceProvider>
      </>
    )

    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Scroll to bottom · 4 messages' }))
    expect(surfaceOneListener).toHaveBeenCalledOnce()
    expect(surfaceTwoListener).not.toHaveBeenCalled()
    unsubscribeFirst()
    unsubscribeSecond()
  })

  it('keeps sibling pane button dormant when only target session is scrolled upwards', () => {
    setThreadAtBottom(false, 'sess-a')
    render(<ScrollToBottomButton sessionId="sess-b" />)

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('preserves distinct message counts across concurrent visible chat panes', () => {
    setThreadAtBottom(false, 'sess-a')
    setThreadAtBottom(false, 'sess-b')
    publishThreadMessagesBelow(12, { paneVisible: true, sessionId: 'sess-a' })
    publishThreadMessagesBelow(3, { paneVisible: true, sessionId: 'sess-b' })

    render(
      <>
        <ScrollToBottomButton sessionId="sess-a" />
        <ScrollToBottomButton sessionId="sess-b" />
      </>
    )

    expect(screen.getByRole('button', { name: 'Scroll to bottom · 12 messages' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Scroll to bottom · 3 messages' })).toBeTruthy()
    act(() => resetThreadScroll('sess-b'))
    expect(screen.getByRole('button', { name: 'Scroll to bottom · 12 messages' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Scroll to bottom · 3 messages' })).toBeNull()
  })

  it('remains unrendered while viewport is positioned at conversation bottom', () => {
    render(<ScrollToBottomButton sessionId="sess-1" />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('renders unread message count badge when displaced upwards without active approvals', () => {
    setThreadAtBottom(false, 'sess-1')
    publishThreadMessagesBelow(12, { paneVisible: true, sessionId: 'sess-1' })
    render(<ScrollToBottomButton sessionId="sess-1" />)

    expect(screen.getByRole('button', { name: 'Scroll to bottom · 12 messages' }).textContent).toBe('12 messages')
    expect(screen.queryByText('Approval needed')).toBeNull()
  })

  it('adapts visually into an approval indicator when pending commands require confirmation', () => {
    establishSimulatedApprovalState()
    setThreadAtBottom(false, 'sess-1')
    render(<ScrollToBottomButton sessionId="sess-1" />)

    expect(screen.getByRole('button', { name: 'Approval needed' })).toBeTruthy()
    expect(screen.getByText('Approval needed')).toBeTruthy()
  })

  it('withholds approval alert while prompt remains visible at baseline', () => {
    establishSimulatedApprovalState()
    render(<ScrollToBottomButton sessionId="sess-1" />)

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('labels generic scroll states properly and responds selectively to targeted approvals', () => {
    establishSimulatedApprovalState()
    setThreadAtBottom(false, 'sess-1')
    setThreadAtBottom(false, 'tile-runtime')
    const view = render(<ScrollToBottomButton sessionId="tile-runtime" />)
    expect(screen.getByRole('button', { name: 'Scroll to bottom' }).textContent).toBe('Scroll to bottom')

    act(() => setApprovalRequest({ command: 'x', description: 'd', sessionId: 'tile-runtime', requestId: 'r1' }))
    expect(screen.getByRole('button', { name: 'Approval needed' })).toBeTruthy()
    act(() => clearApprovalRequest('tile-runtime', 'r1'))
    expect(screen.queryByText('Approval needed')).toBeNull()
    expect(screen.getByRole('button').textContent).toBe('Scroll to bottom')

    view.rerender(<ScrollToBottomButton sessionId="sess-1" />)
    expect(screen.getByRole('button', { name: 'Approval needed' })).toBeTruthy()
  })

  it('triggers bottom alignment request and re-arms position sticky lock upon interaction', () => {
    const scrollRequestListener = vi.fn()
    const stopListening = onScrollToBottomRequest(scrollRequestListener, 'sess-1')
    setThreadAtBottom(false, 'sess-1')
    render(<ScrollToBottomButton sessionId="sess-1" />)

    fireEvent.click(screen.getByRole('button'))

    expect(scrollRequestListener).toHaveBeenCalledTimes(1)
    stopListening()
  })
})
