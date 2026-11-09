import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import { $backgroundStatusBySession } from '@/store/composer-status'
import { $previewStatusBySession } from '@/store/preview-status'
import { $todosBySession } from '@/store/todos'

import { QueuePanel } from '../queue-panel'

import { ComposerStatusStack } from './index'

const noopHandler = () => {}

const queueElement = (
  <QueuePanel
    busy
    editingId={null}
    entries={[{ attachments: [], id: 'queued', queuedAt: 1, text: 'Queued request' }]}
    onDelete={noopHandler}
    onEdit={noopHandler}
    onResume={noopHandler}
    onSendNow={noopHandler}
    parked={false}
  />
)

const createStackHarness = (isQueued: boolean) => (
  <MemoryRouter>
    <ComposerStatusStack queue={isQueued ? queueElement : null} sessionId="owner" />
  </MemoryRouter>
)

function assertElementBefore(firstElement: HTMLElement, secondElement: HTMLElement) {
  expect(firstElement.compareDocumentPosition(secondElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
}

afterEach(() => {
  cleanup()
  $backgroundStatusBySession.set({})
  $previewStatusBySession.set({})
  $todosBySession.set({})
})

describe('Status Stack Preview and Queue Ordering', () => {
  it.each([false, true])('keeps artifact links below the queue with background work: %s', hasBackgroundWork => {
    $todosBySession.set({ owner: [{ id: 'todo', content: 'Task item', status: 'in_progress' }] })
    $previewStatusBySession.set({
      owner: [
        { cwd: '/tmp', id: 'file', label: 'index.html', target: '/tmp/index.html' },
        { cwd: '/tmp', id: 'url', label: 'Live preview', target: 'http://localhost:5174' }
      ]
    })

    if (hasBackgroundWork) {
      $backgroundStatusBySession.set({
        owner: [{ id: 'process', type: 'background', state: 'running', title: 'Preview server' }]
      })
    }

    const view = render(createStackHarness(true))
    const fileNode = screen.getByText('index.html')
    const headerButton = screen.getByRole('button', { name: /1 Queued/ })

    assertElementBefore(screen.getByText('Task item'), fileNode)
    assertElementBefore(headerButton, fileNode)
    expect(screen.queryAllByText('Live preview')).toHaveLength(hasBackgroundWork ? 1 : 0)

    fireEvent.click(headerButton)
    assertElementBefore(screen.getByText('Queued request'), fileNode)

    if (hasBackgroundWork) {
      assertElementBefore(fileNode, screen.getByText('Live preview'))
      act(() => $backgroundStatusBySession.set({}))
      expect(screen.queryByText('Live preview')).toBeNull()
      assertElementBefore(screen.getByText('Queued request'), fileNode)
    }

    view.rerender(createStackHarness(false))
    assertElementBefore(screen.getByText('Task item'), fileNode)
    view.rerender(createStackHarness(true))
    assertElementBefore(screen.getByRole('button', { name: /1 Queued/ }), fileNode)
  })
})
