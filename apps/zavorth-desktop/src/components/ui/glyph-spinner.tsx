/**
 * Zavorth Monospace Unicode Glyph Spinner.
 * High-performance GPU-composited CSS strip animation for terminal braille/orbit loaders.
 */

import './glyph-spinner.css'

import type { CSSProperties } from 'react'
import * as React from 'react'
import spinners, { type BrailleSpinnerName as SpinnerName } from 'unicode-animations'

import { usePaneVisible } from '@/components/pane-shell/pane-visibility'
import { cn } from '@/lib/utils'

export type { SpinnerName }

interface NormalizedGlyphSequence {
  frames: readonly string[]
  interval: number
}

export type GlyphSpinnerVars = CSSProperties & {
  '--glyph-spinner-duration': string
  '--glyph-spinner-frames': number
}

const NORMALIZED_SPINNERS: Record<SpinnerName, NormalizedGlyphSequence> = (() => {
  const catalog = {} as Record<SpinnerName, NormalizedGlyphSequence>
  for (const name of Object.keys(spinners) as SpinnerName[]) {
    const rawDef = spinners[name]
    catalog[name] = {
      frames: rawDef.frames.map(str => [...str][0] ?? '⠀'),
      interval: rawDef.interval
    }
  }
  return catalog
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
}: GlyphSpinnerProps): React.JSX.Element {
  const spinnerConfig = NORMALIZED_SPINNERS[spinner] ?? NORMALIZED_SPINNERS.braille!
  const isPaneVisible = usePaneVisible()

  const dynamicAnimationVars: GlyphSpinnerVars = {
    '--glyph-spinner-duration': `${spinnerConfig.frames.length * spinnerConfig.interval}ms`,
    '--glyph-spinner-frames': spinnerConfig.frames.length
  }

  return (
    <span
      role="status"
      aria-label={ariaLabel}
      className={cn('inline-flex items-center justify-center font-mono leading-none tabular-nums', className)}
    >
      <span
        aria-hidden="true"
        className="glyph-spinner"
        data-paused={paused || !isPaneVisible ? 'true' : undefined}
      >
        <span className="glyph-spinner__strip" style={dynamicAnimationVars}>
          {spinnerConfig.frames.map((frameGlyph, idx) => (
            <span className="glyph-spinner__frame" key={`${idx}:${frameGlyph}`}>
              {frameGlyph}
            </span>
          ))}
        </span>
      </span>
    </span>
  )
}
