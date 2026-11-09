import type { AnnotateEvidence } from '@zavorth/shared'

import { translateNow } from '@/i18n'
import { isExcludedPath } from '@/lib/excluded-paths'

import { refreshRepoStatus, repoStatusForCwd } from './coding-status'
import { notify } from './notifications'
import { revealReview } from './review'
import { $busy, $currentCwd, $selectedStoredSessionId } from './session'

// Post-turn diff offer: a flush pins comments into the composer, the turn runs,
// and when it settles we offer the review pane (diff + ship bar) over the SAME
// session context. Pure presentation: no durable state of its own (the durable
// evidence receipt belongs to the runtime proof ledger), and the probe is dry —
// it rides the shared repo-status cache, so no bridge or non-repo cwd simply
// means "no offer".

const OFFER_TTL_MS = 30 * 60 * 1000

interface PendingAnnotateDiffOffer {
  expiresAt: number
  sessionId: null | string
}

let pending: PendingAnnotateDiffOffer | null = null
let unsubscribeBusy: (() => void) | null = null
let settling = false

function disarmAnnotateGitOffer(): void {
  pending = null
  unsubscribeBusy?.()
  unsubscribeBusy = null
}

export function markAnnotateGitOfferPending(evidence: AnnotateEvidence): void {
  pending = {
    expiresAt: Date.now() + OFFER_TTL_MS,
    sessionId: evidence.sessionId
  }

  if (unsubscribeBusy) {
    return
  }

  let running = $busy.get()

  unsubscribeBusy = $busy.subscribe(busy => {
    const settled = running && !busy
    running = busy

    if (settled && pending) {
      void settleAnnotateGitOffer(pending)
    }
  })
}

async function settleAnnotateGitOffer(marker: PendingAnnotateDiffOffer): Promise<void> {
  disarmAnnotateGitOffer()

  if (settling || Date.now() > marker.expiresAt) {
    return
  }

  // A settle from another conversation's turn must not offer that diff here.
  if (marker.sessionId && marker.sessionId !== $selectedStoredSessionId.get()) {
    return
  }

  settling = true

  try {
    const cwd = $currentCwd.get()?.trim()

    if (cwd) {
      await refreshRepoStatus(cwd)
    }

    const status = cwd ? repoStatusForCwd(cwd).get() : null

    if (!status) {
      return
    }

    const changedFiles = status.files.filter(file => !isExcludedPath(file.path)).length

    if (changedFiles === 0) {
      return
    }

    notify({
      action: {
        label: translateNow('preview.web.diffOfferReview'),
        onClick: () => revealReview()
      },
      icon: 'diff',
      kind: 'info',
      message: translateNow('preview.web.diffOfferBody', changedFiles),
      title: translateNow('preview.web.diffOfferTitle')
    })
  } finally {
    settling = false
  }
}

/** Test hook: drop the armed marker/subscription so cases cannot leak. */
export function _resetAnnotateGitOfferForTests(): void {
  disarmAnnotateGitOffer()
  settling = false
}
