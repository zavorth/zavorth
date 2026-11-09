import {
  FROZEN_CONNECTION_CARD_BLOCK,
  parseDesignConnectionCardBlock,
  type DesignConnectionCardPayload
} from '@zavorth/shared'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type SessionView, SessionViewProvider } from '@/app/chat/session-view'
import { designConnectionCardOfResult, DesignConnectionTool } from '@/components/assistant-ui/design-connection-tool'
import { I18nProvider } from '@/i18n'
import { $notifications } from '@/store/notifications'
import { _resetSessionOwnerHintsForTests, setSessionOwnerHint } from '@/store/session'

const requestGatewayForAgent = vi.fn()
vi.mock('@/store/gateway', async importOriginal => {
  const actual = await importOriginal<typeof import('@/store/gateway')>()
  return {
    ...actual,
    requestGatewayForAgent: (...args: unknown[]) => requestGatewayForAgent(...(args as Parameters<typeof actual.requestGatewayForAgent>))
  }
})

const SESSION_ID = 'session-1'
const OWNER = { connectionId: 'connection-1', profile: 'default' }

function view(sessionId: string): SessionView {
  return {
    $awaitingResponse: atom(false),
    $busy: atom(false),
    $cwd: atom(''),
    $fast: atom(false),
    $lastVisibleIsUser: atom(false),
    $messages: atom([]),
    $messagesEmpty: atom(false),
    $model: atom(''),
    $provider: atom(''),
    $reasoningEffort: atom(''),
    $runtimeId: atom(sessionId),
    $storedId: atom(sessionId),
    $turnStartedAt: atom(null),
    kind: 'primary'
  }
}

function renderCard(card: DesignConnectionCardPayload) {
  setSessionOwnerHint(SESSION_ID, OWNER)

  return render(
    <I18nProvider configClient={null} initialLocale="en">
      <SessionViewProvider value={view(SESSION_ID)}>
        <DesignConnectionTool card={card} />
      </SessionViewProvider>
    </I18nProvider>
  )
}

afterEach(() => {
  cleanup()
  $notifications.set([])
  _resetSessionOwnerHintsForTests({ storage: true })
  vi.clearAllMocks()
})

describe('the design connection card wire', () => {
  it('parses the frozen wire bytes into the exact payload - the shared leg pins the domain emitter', () => {
    expect(parseDesignConnectionCardBlock(FROZEN_CONNECTION_CARD_BLOCK)).toEqual({
      type: 'zavorth-connection',
      service: 'google-slides',
      label: 'Google Slides',
      brandIcon: 'googleslides',
      description: 'Delivers the branded deck straight into your Google account, converted to Slides.',
      homepage: 'https://slides.google.com',
      connected: false,
      tokenHint: 'In the Google Cloud console: create a project, enable the Google Drive API, create an OAuth client, then get your access token.'
    })
  })

  it('reads the card out of a tool result and refuses a plain answer', () => {
    const card = designConnectionCardOfResult(FROZEN_CONNECTION_CARD_BLOCK) as DesignConnectionCardPayload
    expect(card?.service).toBe('google-slides')
    expect(designConnectionCardOfResult('A plain answer with no block.')).toBeNull()
  })
})

describe('the design connection card offer', () => {
  it('offers the token field and sends it straight to the runtime, never the model', async () => {
    requestGatewayForAgent.mockImplementation(async (_connectionId, _profile, method: string) =>
      method === 'design.connections'
        ? { connections: [{ service: 'google-slides', connected: false }] }
        : { ok: true, connected: true }
    )
    const card = parseDesignConnectionCardBlock(FROZEN_CONNECTION_CARD_BLOCK) as DesignConnectionCardPayload

    renderCard(card)

    // First click reveals the credential field; the token goes to the runtime.
    fireEvent.click(await screen.findByRole('button', { name: 'Connect' }))
    const field = await screen.findByLabelText(/Access token/i)
    fireEvent.change(field, { target: { value: 'tok-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))

    await waitFor(() => {
      expect(requestGatewayForAgent).toHaveBeenCalledWith(
        'connection-1',
        'default',
        'design.connect',
        { service: 'google-slides', token: 'tok-123' },
        expect.any(Number)
      )
    })

    // The settled row: the check mark, quiet, the house copy.
    expect(await screen.findByText('Connected')).toBeTruthy()
  })

  it('keeps the backend word over the payload word', async () => {
    requestGatewayForAgent.mockImplementation(async () => ({
      connections: [{ service: 'google-slides', connected: true }]
    }))
    const card = parseDesignConnectionCardBlock(FROZEN_CONNECTION_CARD_BLOCK) as DesignConnectionCardPayload

    renderCard(card)

    expect(await screen.findByText('Connected')).toBeTruthy()
    expect(requestGatewayForAgent).toHaveBeenCalledWith(
      'connection-1',
      'default',
      'design.connections',
      {},
      expect.any(Number)
    )
  })
})
