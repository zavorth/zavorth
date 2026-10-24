import { useCallback, useEffect, useState } from 'react'

import { useSessionView } from '@/app/chat/session-view'
import { useStoreSelector } from '@/lib/use-session-slice'
import { $activeGatewayProfile } from '@/store/profile'
import { $connection, getSessionOwnerHint } from '@/store/session'
import { transcriptTailState } from '@/store/transcript-tail'

import { cachedTimelineIndex, fetchTimelineIndex, type TimelineIndex, timelineIndexKey } from './timeline-index'

export function useTimelineHistory() {
  const sessionView = useSessionView()
  const storedId = useStoreSelector(sessionView.$storedId, id => id)
  const runtimeId = useStoreSelector(sessionView.$runtimeId, id => id)

  const connectionId = useStoreSelector(
    $connection,
    connection => connection?.connectionId || (connection?.mode === 'local' ? 'local' : '')
  )

  const activeProfile = useStoreSelector($activeGatewayProfile, profile => profile)

  const owner = storedId
    ? getSessionOwnerHint(storedId, connectionId ? { connectionId, profile: activeProfile } : undefined)
    : undefined

  const scope = owner
    ? { connectionId: owner.connectionId, profile: owner.targetProfile || owner.profile }
    : (transcriptTailState(storedId)?.profile ?? { connectionId, profile: activeProfile })

  const key = timelineIndexKey(storedId ?? '', scope)
  const [index, setIndex] = useState<{ key: string; value: TimelineIndex } | null>(null)
  const [failedKey, setFailedKey] = useState<string | null>(null)

  const loadMore = useCallback(async () => {
    if (!storedId) {
      return
    }

    try {
      const value = await fetchTimelineIndex(storedId, scope)
      if (sessionView.$storedId.get() === storedId && sessionView.$runtimeId.get() === runtimeId) {
        setIndex({ key, value })
        setFailedKey(null)
      }
    } catch {
      setFailedKey(key)
    }
  }, [key, storedId, runtimeId, sessionView, scope])

  useEffect(() => {
    if (!storedId) {
      return
    }

    const timer = window.setTimeout(() => {
      void loadMore()
    }, 200)

    return () => window.clearTimeout(timer)
  }, [loadMore, storedId])

  const value = index?.key === key ? index.value : cachedTimelineIndex(key)

  return { ...value, failed: failedKey === key, loadMore }
}
