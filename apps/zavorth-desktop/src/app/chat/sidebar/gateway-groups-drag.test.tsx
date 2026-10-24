/**
 * Test suite: GatewayGroupsDrag
 * Sovereign Zavorth Desktop Verification Contract
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { $connectionsRegistry } from '@/store/connection-registry-state'
import { setSidebarGrouping } from '@/store/layout'
import { $profiles } from '@/store/profile'
import { $sessions } from '@/store/session'
import { makeSessionInfo } from '@/test/session-info'

import { $gatewayGroupOrder } from './gateway-group-preferences'

import { ChatSidebar } from './index'


const noop = () => {}

const mount = () =>
  render(
    <MemoryRouter>
      <SidebarProvider>
        <ChatSidebar
          currentView="chat"
          onArchiveSession={noop}
          onBranchSession={noop}
          onDeleteSession={noop}
          onLoadMoreSessions={noop}
          onManageCronJob={noop}
          onNavigate={noop}
          onNewSessionInWorkspace={noop}
          onNewSessionSplit={noop}
          onResumeSession={vi.fn()}
          onTriggerCronJob={async () => {}}
        />
      </SidebarProvider>
    </MemoryRouter>
  )

afterEach(() => {
  cleanup()
  $gatewayGroupOrder.set([])
})

it('reorders gateway sections by dragging the header label, not only the grab handle', async () => {
  mount()
  act(() => {
    $connectionsRegistry.set({
      version: 2,
      primary: 'local',
      secureTokenStorage: true,
      connections: [
        { id: 'local', label: 'This device', kind: 'local', tokenSet: false, tokenPreview: null },
        { id: 'remote-1', label: 'Homelab', kind: 'remote', tokenSet: false, tokenPreview: null }
      ]
    })
    $profiles.set([{ name: 'default', is_default: true }] as typeof $profiles.value)
    setSidebarGrouping('profile')
    $sessions.set(
      ['local', 'remote-1'].map(connection_id =>
        makeSessionInfo({ id: connection_id, connection_id, profile: 'default', last_active: Date.now() / 1000 })
      )
    )
  })

  const sectionIds = () =>
    [...document.querySelectorAll('[data-gateway-section]')].map(node => node.getAttribute('data-gateway-section'))

  const device = screen.getByText('This device').closest('[data-gateway-section]') as HTMLElement
  expect(sectionIds()).toEqual([JSON.stringify(['gateway', 'remote-1']), JSON.stringify(['gateway', 'local'])])

  const label = within(device).getByRole('button', { expanded: true, name: 'This device' })
  label.focus()
  await act(async () => {
    fireEvent.keyDown(label, { code: 'Space', key: ' ' })
    await Promise.resolve()
  })
  await act(async () => {
    fireEvent.keyDown(label, { code: 'ArrowUp', key: 'ArrowUp' })
    await Promise.resolve()
  })
  await act(async () => {
    fireEvent.keyDown(label, { code: 'Space', key: ' ' })
    await Promise.resolve()
  })

  expect($gatewayGroupOrder.get()[0]).toBe(JSON.stringify(['gateway', 'local']))
  expect(sectionIds()[0]).toBe(JSON.stringify(['gateway', 'local']))
})
