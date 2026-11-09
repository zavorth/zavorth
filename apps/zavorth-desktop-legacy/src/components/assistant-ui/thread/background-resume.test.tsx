import { act, cleanup, render } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, expect, it } from 'vitest'

import { PRIMARY_SESSION_VIEW, SessionViewProvider } from '@/app/chat/session-view'
import { $activeSessionId, $busy } from '@/store/session'
import { $subagentsBySession, upsertSubagent } from '@/store/subagents'

import { BackgroundResumeNotice } from './status'

afterEach(() => {
  cleanup()
  $activeSessionId.set(null)
  $busy.set(false)
  $subagentsBySession.set({})
})

it('restricts background waiting status locally to session without echoing child thinking telemetry', () => {
  $activeSessionId.set('remote-session')
  $busy.set(true)
  upsertSubagent('session-owner', { goal: 'Verify dependencies', status: 'running', subagent_id: 'worker-node' })
  upsertSubagent('session-owner', { text: '(°□°) calculating...' }, false, 'subagent.thinking')
  const $ownerBusyState = atom(false)
  const simulatedView = {
    ...PRIMARY_SESSION_VIEW,
    $busy: $ownerBusyState,
    $runtimeId: atom<string | null>('session-owner')
  }

  const { container } = render(
    <SessionViewProvider value={simulatedView}>
      <BackgroundResumeNotice />
    </SessionViewProvider>
  )

  expect(container.querySelector('[role="status"]')).toBeTruthy()
  expect(container.textContent).not.toContain('calculating')
  expect(container.querySelector('.shimmer')).toBeNull()

  act(() => $ownerBusyState.set(true))
  expect(container.querySelector('[role="status"]')).toBeNull()
  act(() => $ownerBusyState.set(false))
  expect(container.querySelector('[role="status"]')).toBeTruthy()
  act(() =>
    upsertSubagent('session-owner', { status: 'completed', subagent_id: 'worker-node' }, true, 'subagent.complete')
  )
  expect(container.querySelector('[role="status"]')).toBeNull()
})
