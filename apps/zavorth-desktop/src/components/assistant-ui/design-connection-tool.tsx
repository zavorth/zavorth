/**
 * The design connection card — the house ConnectorCard kit rendering the
 * design tools' "not connected yet" answer.
 *
 * The tool emits a machine-readable card block beside its readable steps;
 * this leaf parses it (the shared protocol leg) and offers the connect the
 * only honest way these connections work: the operator pastes the access
 * token, it travels straight to the runtime (`design.connect`) and never
 * through the model conversation. The identity ladder picks the brand
 * mark, the backend owns the live state (`design.connections`); the card
 * is a presentation leaf, not a source of truth.
 */

import type { ToolCallMessagePartProps } from '@assistant-ui/react'
import {
  parseDesignConnectionCardBlock,
  type DesignConnectionCardPayload
} from '@zavorth/shared'
import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { resolveSessionOwner } from '@/app/session/hooks/use-session-actions/utils'
import { ConnectorCard, ConnectorRow, ConnectorSummary } from '@/components/ui/connector-card'
import { useI18n } from '@/i18n'
import { connectorText } from '@/lib/connector-tools'
import { triggerHaptic } from '@/lib/haptics'
import { requestGatewayForAgent } from '@/store/gateway'
import { notifyError } from '@/store/notifications'
import { $activeGatewayProfile } from '@/store/profile'
import { assertSessionOwnerResolved } from '@/store/session-owner-resolution'
import { isSessionOwnerRoute } from '@/store/session-request-router'

interface ConnectorOwner {
  connectionId: null | string
  profile: string
}

const RPC_TIMEOUT_MS = 45_000

/** Reads the card payload out of a tool answer; null keeps the plain rendering. */
export function designConnectionCardOfResult(
  result: ToolCallMessagePartProps['result']
): DesignConnectionCardPayload | null {
  const text = connectorText(result)

  return text !== undefined ? parseDesignConnectionCardBlock(text) : null
}

export function DesignConnectionTool({ card }: { card: DesignConnectionCardPayload }) {
  const { t } = useI18n()
  const copy = t.connectors
  const view = useSessionView()
  const storedId = useStore(view.$storedId)
  const [owner, setOwner] = useState<ConnectorOwner | null>(null)
  const [connected, setConnected] = useState(card.connected)
  const [token, setToken] = useState('')
  const [envOpen, setEnvOpen] = useState(false)
  const [working, setWorking] = useState(false)

  // The session's owner routes the card's RPCs to the socket that owns this
  // conversation - the same resolution the house connector card uses.
  useEffect(() => {
    if (!storedId) {
      setOwner(null)

      return
    }

    let cancelled = false
    const ambientProfile = $activeGatewayProfile.get()

    void resolveSessionOwner(storedId)
      .then(scope => {
        assertSessionOwnerResolved(scope, { method: 'design.connect', sessionId: storedId })

        if (!cancelled) {
          setOwner({
            connectionId: isSessionOwnerRoute(scope) ? scope.connectionId : null,
            profile: isSessionOwnerRoute(scope) ? scope.profile : scope || ambientProfile
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOwner(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [storedId])

  // The payload rode a tool answer; the backend owns the live state. The
  // refresh is display-only, so a failed ask keeps the payload's word.
  useEffect(() => {
    if (!owner) {
      return
    }

    let cancelled = false

    void requestGatewayForAgent<{ connections?: unknown[] }>(
      owner.connectionId,
      owner.profile,
      'design.connections',
      {},
      RPC_TIMEOUT_MS
    )
      .then(reply => {
        const row = Array.isArray(reply?.connections)
          ? reply.connections.find(
              entry => typeof entry === 'object' && entry !== null && (entry as Record<string, unknown>).service === card.service
            )
          : undefined

        if (!cancelled && row !== undefined) {
          setConnected((row as Record<string, unknown>).connected === true)
        }
      })
      .catch(() => {
        // Display-only refresh: the card keeps the payload's word.
      })

    return () => {
      cancelled = true
    }
  }, [owner, card.service])

  const submit = async (): Promise<void> => {
    if (!owner || working || token.trim().length === 0) {
      return
    }

    setWorking(true)

    try {
      await requestGatewayForAgent<Record<string, unknown>>(
        owner.connectionId,
        owner.profile,
        'design.connect',
        { service: card.service, token: token.trim() },
        RPC_TIMEOUT_MS
      )
      triggerHaptic('submit')
      setConnected(true)
      setEnvOpen(false)
      setToken('')
    } catch (error) {
      notifyError(error, copy.connectErrorFor(card.label))
    } finally {
      setWorking(false)
    }
  }

  // The homepage rides along so the identity ladder can wear the product's
  // own favicon when no shippable glyph exists (the Canva trademark case).
  const connector = { homepage: card.homepage, name: card.service, title: card.label }

  // Without a resolved owner the card degrades to the settled summary: the
  // state stays display-only and no control can misroute.
  if (!owner || connected) {
    return (
      <div className="my-2 grid min-w-0 max-w-lg gap-1">
        <ConnectorSummary
          connector={connector}
          meta={connected ? copy.connected : copy.notConnected}
          tone={connected ? 'ok' : undefined}
        />
      </div>
    )
  }

  return (
    <div className="my-2 grid min-w-0 max-w-lg gap-1" data-connector-offer>
      <ConnectorCard title={copy.title}>
        <ConnectorRow
          action={{
            busy: working,
            disabled: envOpen && token.trim().length === 0,
            label: copy.connect,
            onClick: () => {
              if (envOpen) {
                void submit()
              } else {
                setEnvOpen(true)
              }
            }
          }}
          connector={connector}
          cue={card.description}
          envDraft={{ accessToken: token }}
          envFields={envOpen ? [{ name: 'accessToken', prompt: copy.tokenPrompt, required: true }] : []}
          envOpen={envOpen}
          envRequired={envOpen ? card.tokenHint : undefined}
          mark="idle"
          markLabel={copy.notConnected}
          onEnvChange={(_key, value) => setToken(value)}
        />
      </ConnectorCard>
    </div>
  )
}
