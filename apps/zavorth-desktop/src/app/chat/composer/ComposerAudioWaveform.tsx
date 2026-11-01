import type { FC } from 'react'
import { Square } from '@/lib/icons'
import { cn } from '@/lib/utils'

export interface ComposerAudioWaveformProps {
  readonly level: number
  readonly elapsedSeconds?: number
  readonly onStop: () => void
  readonly disabled?: boolean
  readonly className?: string
}

const BAR_MULTIPLIERS = [0.35, 0.65, 0.95, 1.0, 0.9, 0.6, 0.35] as const
const MIN_BAR_HEIGHT_PX = 4
const MAX_BAR_HEIGHT_PX = 20

function computeBarHeightPx(level: number, multiplier: number): number {
  const scaled = Math.round(MIN_BAR_HEIGHT_PX + level * (MAX_BAR_HEIGHT_PX - MIN_BAR_HEIGHT_PX) * multiplier)
  return Math.max(MIN_BAR_HEIGHT_PX, Math.min(MAX_BAR_HEIGHT_PX, scaled))
}

export const ComposerAudioWaveform: FC<ComposerAudioWaveformProps> = ({
  level,
  onStop,
  disabled = false,
  className
}) => {
  const clampedLevel = Math.max(0, Math.min(1, level))

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-950/20 px-2.5 py-1 backdrop-blur-xs select-none',
        className
      )}
      role="status"
      aria-live="polite"
      aria-label="Recording voice. Speak now or press Ctrl+M to commit."
    >
      <div className="flex h-5 items-center gap-0.75" aria-hidden="true">
        {BAR_MULTIPLIERS.map((multiplier, index) => {
          const heightPx = computeBarHeightPx(clampedLevel, multiplier)
          return (
            <span
              key={`waveform-bar-${index}`}
              className="w-1 rounded-full bg-[#22c55e] transition-all duration-75 ease-out"
              style={{ height: `${heightPx}px` }}
            />
          )
        })}
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={onStop}
        title="Stop recording and transcribe (Ctrl+M)"
        aria-label="Stop recording and transcribe"
        className="flex size-6 items-center justify-center rounded-full bg-red-500/15 text-red-500 transition-colors hover:bg-red-500/25 active:scale-95 disabled:pointer-events-none disabled:opacity-50"
      >
        <Square className="size-2.5 fill-red-500 text-red-500" />
      </button>

      <span className="text-[0.6875rem] font-medium tracking-tight text-emerald-400/90 font-mono">
        Ctrl+M
      </span>
    </div>
  )
}
