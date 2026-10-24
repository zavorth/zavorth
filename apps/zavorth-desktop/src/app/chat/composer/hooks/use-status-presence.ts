import { useSyncExternalStore } from 'react'

import { $composerActionsBySession } from '@/store/composer-actions'
import { $statusItemsBySession } from '@/store/composer-status'
import { $previewStatusBySession } from '@/store/preview-status'
import { $sessionControlBySession } from '@/store/session-control'

interface PresenceFeed {
  get(): Record<string, unknown[] | undefined>
  listen(listener: () => void): () => void
}

const PRESENCE_FEEDS: PresenceFeed[] = [$statusItemsBySession, $composerActionsBySession, $previewStatusBySession]

const subscribePresenceFeeds = (onChange: () => void) => {
  const unsubscribeCallbacks = [
    ...PRESENCE_FEEDS.map(feed => feed.listen(onChange)),
    $sessionControlBySession.listen(onChange)
  ]

  return () => {
    for (const unsubscribe of unsubscribeCallbacks) {
      unsubscribe()
    }
  }
}

export function useSessionStatusPresence(sessionId: string | null): boolean {
  return useSyncExternalStore(subscribePresenceFeeds, () => {
    if (!sessionId) {
      return false
    }

    if (PRESENCE_FEEDS.some(feed => (feed.get()[sessionId]?.length ?? 0) > 0)) {
      return true
    }

    const sessionControl = $sessionControlBySession.get()[sessionId]

    return Boolean(
      sessionControl?.error ||
      (sessionControl?.snapshot &&
        (sessionControl.snapshot.goal !== null ||
          sessionControl.snapshot.loop !== null ||
          sessionControl.snapshot.heartbeat !== null))
    )
  })
}
