import { useEffect, useState } from 'react'
import { resolveSessionOwner } from '@/app/session/hooks/use-session-actions/utils'
import type { ConnectorRow } from '@/lib/connector-tools'
import { requestGatewayForAgent } from '@/store/gateway'
import { $activeGatewayProfile } from '@/store/profile'
import { assertSessionOwnerResolved } from '@/store/session-owner-resolution'
import { isSessionOwnerRoute } from '@/store/session-request-router'

export type ConnectorCatalog =
  | { status: 'loading' }
  | { rows: ConnectorRow[]; status: 'ready' }
  | { status: 'unavailable' }

const CONNECTOR_REQUEST_TIMEOUT_MS = 15_000

export function useConnectorCatalog(
  storedSessionId: null | string,
  runtimeSessionId: null | string
): ConnectorCatalog {
  const [catalogState, setCatalogState] = useState<ConnectorCatalog>(() =>
    storedSessionId && runtimeSessionId ? { status: 'loading' } : { status: 'unavailable' }
  )

  useEffect(() => {
    if (!storedSessionId || !runtimeSessionId) {
      setCatalogState({ status: 'unavailable' })
      return
    }

    setCatalogState({ status: 'loading' })
    let isRequestCancelled = false
    const ambientProfile = $activeGatewayProfile.get()

    void resolveSessionOwner(storedSessionId)
      .then(ownerScope => {
        assertSessionOwnerResolved(ownerScope, {
          method: 'connectors.list',
          sessionId: storedSessionId
        })

        const resolvedConnectionId = isSessionOwnerRoute(ownerScope) ? ownerScope.connectionId : null
        const resolvedProfile = isSessionOwnerRoute(ownerScope)
          ? ownerScope.profile
          : ownerScope || ambientProfile

        return requestGatewayForAgent<{ available: boolean; connectors: ConnectorRow[] }>(
          resolvedConnectionId,
          resolvedProfile,
          'connectors.list',
          { session_id: runtimeSessionId },
          CONNECTOR_REQUEST_TIMEOUT_MS
        )
      })
      .then(result => {
        if (!isRequestCancelled) {
          setCatalogState(
            result.available
              ? { rows: result.connectors, status: 'ready' }
              : { status: 'unavailable' }
          )
        }
      })
      .catch(() => {
        if (!isRequestCancelled) {
          setCatalogState({ status: 'unavailable' })
        }
      })

    return () => {
      isRequestCancelled = true
    }
  }, [storedSessionId, runtimeSessionId])

  return catalogState
}
