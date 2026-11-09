import React, { useState } from 'react'

import type { SessionCheckpoint } from '@/domain/session'
import { useI18n } from '@/i18n'
import { Bookmark, RefreshCw } from '@/lib/icons'

export interface CheckpointBadgeProps {
  readonly checkpoint: SessionCheckpoint
  readonly onRestore: (checkpoint: SessionCheckpoint) => void
  readonly disabled?: boolean
}

export const CheckpointBadge: React.FC<CheckpointBadgeProps> = ({
  checkpoint,
  onRestore,
  disabled = false
}) => {
  const { t } = useI18n()
  const [confirming, setConfirming] = useState(false)

  const gov = t.governance?.checkpoint ?? {
    turnLabel: 'Turn',
    restoreCheckpoint: 'Restore Checkpoint',
    restoreConfirm: 'Confirm Restore'
  }

  const handleRestoreClick = () => {
    if (!confirming) {
      setConfirming(true)
      return
    }

    setConfirming(false)
    onRestore(checkpoint)
  }

  return (
    <div className="inline-flex items-center gap-2 rounded-md border border-neutral-800 bg-neutral-900/60 px-2.5 py-1 text-[11px] text-neutral-400 backdrop-blur-sm transition-colors hover:border-neutral-700">
      <Bookmark className="h-3.5 w-3.5 text-blue-400" />
      <span className="font-mono text-neutral-300">
        {gov.turnLabel ?? 'Turn'} #{checkpoint.turnIndex + 1}
      </span>

      {checkpoint.summary && (
        <span className="max-w-[160px] truncate text-neutral-400" title={checkpoint.summary}>
          {checkpoint.summary}
        </span>
      )}

      <button
        type="button"
        onClick={handleRestoreClick}
        disabled={disabled}
        title={confirming ? (gov.restoreConfirm ?? 'Confirm Restore') : (gov.restoreCheckpoint ?? 'Restore Checkpoint')}
        className={`ml-1 flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-all ${
          confirming
            ? 'border border-amber-500/40 bg-amber-500/20 text-amber-200'
            : 'border border-white/10 bg-white/5 text-neutral-300 hover:bg-white/10 hover:text-white'
        } disabled:opacity-50`}
      >
        <RefreshCw className={`h-2.5 w-2.5 ${confirming ? 'animate-spin' : ''}`} />
        <span>
          {confirming ? `${gov.restoreConfirm ?? 'Confirm'}?` : (gov.restoreCheckpoint ?? 'Restore')}
        </span>
      </button>

      {confirming && (
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="text-[10px] text-neutral-500 hover:text-neutral-300"
        >
          Cancel
        </button>
      )}
    </div>
  )
}
