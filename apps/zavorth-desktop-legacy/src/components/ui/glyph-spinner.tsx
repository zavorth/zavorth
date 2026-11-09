import './glyph-spinner.css'

import type { CSSProperties } from 'react'
import spinners, { type BrailleSpinnerName as SpinnerName } from 'unicode-animations'

import { usePaneVisible } from '@/components/pane-shell/pane-visibility'
import { cn } from '@/lib/utils'

export type { SpinnerName }

interface NormalisedSpinner {
  frames: readonly string[]
  interval: number
}

export type GlyphSpinnerVars = CSSProperties & {
  '--glyph-spinner-duration': string
  '--glyph-spinner-frames': number
}

const FRAMES_REGISTRY: Record<SpinnerName, NormalisedSpinner> = (() => {
  const map = {} as Record<SpinnerName, NormalisedSpinner>

  for (const name of Object.keys(spinners) as SpinnerName[]) {
    const raw = spinners[name]
    map[name] = {
      frames: raw.frames.map(frame => [...frame][0] ?? '⠀'),
      interval: raw.interval
    }
  }

  return map
})()

export interface GlyphSpinnerProps {
  ariaLabel?: string
  className?: string
  paused?: boolean
  spinner?: SpinnerName
}

export function GlyphSpinner({
  ariaLabel = 'Loading',
  className,
  paused = false,
  spinner = 'braille'
}: GlyphSpinnerProps) {
  const spinnerDef = FRAMES_REGISTRY[spinner] ?? FRAMES_REGISTRY.braille!
  const isPaneVisible = usePaneVisible()

  const customVars: GlyphSpinnerVars = {
    '--glyph-spinner-duration': `${spinnerDef.frames.length * spinnerDef.interval}ms`,
    '--glyph-spinner-frames': spinnerDef.frames.length
  }

  return (
    <span
      aria-label={ariaLabel}
      className={cn('inline-flex items-center justify-center font-mono leading-none tabular-nums', className)}
      role="status"
    >
      <span aria-hidden="true" className="glyph-spinner" data-paused={paused || !isPaneVisible ? 'true' : undefined}>
        <span className="glyph-spinner__strip" style={customVars}>
          {spinnerDef.frames.map((frame, index) => (
            <span className="glyph-spinner__frame" key={`${index}:${frame}`}>
              {frame}
            </span>
          ))}
        </span>
      </span>
    </span>
  )
}
