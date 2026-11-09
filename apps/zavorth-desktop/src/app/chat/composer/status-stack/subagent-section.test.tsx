import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import { $subagentsBySession, upsertSubagent } from '@/store/subagents'

import { ComposerStatusStack } from './index'

vi.mock('@/lib/use-enter-animation', () => ({ useEnterAnimation: () => undefined }))

vi.stubGlobal(
  'ResizeObserver',
  class {
    disconnect() {}
    observe() {}
    unobserve() {}
  }
)

afterEach(() => {
  cleanup()
  $subagentsBySession.set({})
})

it('restricts active subagent roster exclusively to current session scope', () => {
  for (let i = 0; i < 5; i++) {
    upsertSubagent('owner', { subagent_id: `child-${i}`, goal: `Task ${i}`, status: i ? 'queued' : 'running' })
  }

  upsertSubagent('other-profile', { subagent_id: 'foreign', goal: 'Private foreign task' })
  upsertSubagent('owner', { subagent_id: 'child-0', text: 'Reading actual source' }, false, 'subagent.progress')

  const view = render(
    <MemoryRouter>
      <ComposerStatusStack queue={null} sessionId="owner" />
    </MemoryRouter>
  )

  expect(screen.queryByText('Task 0')).toBeNull()
  expect(screen.queryByText('Private foreign task')).toBeNull()
  const headerButton = screen.getByRole('button', { name: /5 Subagents/ })
  fireEvent.click(headerButton)
  expect(screen.getByText('Task 0')).toBeTruthy()
  expect(screen.getByText('Reading actual source')).toBeTruthy()
  fireEvent.click(headerButton)
  expect(screen.queryByText('Task 0')).toBeNull()
  expect(screen.queryByText('Task 4')).toBeNull()
  expect(headerButton.getAttribute('aria-expanded')).toBe('false')
  act(() => upsertSubagent('owner', { subagent_id: 'child-0', text: 'More progress' }, false, 'subagent.progress'))
  expect(screen.queryByText('Task 0')).toBeNull()
  fireEvent.click(headerButton)
  expect(screen.getByText('Task 0')).toBeTruthy()
  expect(screen.getByText('Task 4')).toBeTruthy()
  expect(screen.getByText('More progress')).toBeTruthy()
  view.rerender(
    <MemoryRouter>
      <ComposerStatusStack queue={null} sessionId="empty" />
    </MemoryRouter>
  )
  expect(screen.queryByText('Task 0')).toBeNull()
})

it('preserves text input drafts when toggling collapsible subagent views', () => {
  upsertSubagent('owner', { subagent_id: 'child', goal: 'Single task' })

  const view = render(
    <MemoryRouter>
      <ComposerStatusStack queue={null} sessionId="owner" />
    </MemoryRouter>
  )

  fireEvent.click(screen.getByRole('button', { name: /1 Subagent/ }))
  fireEvent.click(screen.getByRole('button', { name: /Single task/ }))
  expect(view.container.querySelector('[data-slot="composer-subagent-detail"]')).toBeTruthy()
  const draftInput = screen.getByRole('textbox')
  fireEvent.change(draftInput, { target: { value: 'Keep this draft' } })
  const headerButton = screen.getByRole('button', { name: /1 Subagent/ })
  fireEvent.click(headerButton.firstElementChild!)
  expect(screen.queryByText('Single task')).toBeNull()
  expect(view.container.querySelector('[data-slot="composer-subagent-detail"]')).toBeNull()
  expect(headerButton.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(headerButton)
  expect(view.container.querySelector('[data-slot="composer-subagent-detail"]')).toBeTruthy()
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Keep this draft')
})

it('unmounts status frame only after all queued and running subagents conclude', () => {
  upsertSubagent('owner', { subagent_id: 'child', goal: 'Live task' })
  render(
    <MemoryRouter>
      <ComposerStatusStack queue={null} sessionId="owner" />
    </MemoryRouter>
  )
  fireEvent.click(screen.getByRole('button', { name: /1 Subagent/ }))
  expect(screen.getByText('Live task')).toBeTruthy()
  act(() => upsertSubagent('owner', { subagent_id: 'child', status: 'completed' }, false, 'subagent.complete'))
  expect(screen.queryByText('Live task')).toBeNull()
})
