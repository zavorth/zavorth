import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'

import { AlertCircle, Clock, type IconComponent } from '@/lib/icons'
import { $petActivity, $petState, type PetState } from '@/store/pet'

type Tone = 'error' | 'wait'

interface Spec {
  lines: string[]
  glyph?: IconComponent
  tone?: Tone
}

const PET_SPECS: Partial<Record<PetState, Spec>> = {
  failed: {
    glyph: AlertCircle,
    lines: ['hit a snag', 'welp', 'that broke', 'oof', 'snagged'],
    tone: 'error'
  },
  review: {
    lines: [
      'thinking…',
      'reading…',
      'reviewing…',
      'pondering…',
      'connecting dots…',
      'sizing it up…',
      'tracing it…',
      'mulling…',
      'scheming…',
      'hmm…'
    ]
  },
  run: {
    lines: [
      'working…',
      'on it…',
      'crunching…',
      'tinkering…',
      'cooking…',
      'in the weeds…',
      'wiring it up…',
      'making moves…',
      'heads down…',
      'hammering away…'
    ]
  },
  waiting: {
    glyph: Clock,
    lines: ['your turn', 'all yours', 'over to you', 'ball’s in your court', 'awaiting orders'],
    tone: 'wait'
  }
}

const TONE_COLOR_MAP: Record<Tone, string> = {
  error: 'var(--ui-red)',
  wait: 'var(--ui-yellow)'
}

function selectNonRepeatingLine(lines: string[], currentLine: string): string {
  if (lines.length <= 1) {
    return lines[0] ?? ''
  }

  let candidate = currentLine
  while (candidate === currentLine) {
    candidate = lines[Math.floor(Math.random() * lines.length)]
  }

  return candidate
}

export function PetBubble() {
  const currentState = useStore($petState)
  const currentActivity = useStore($petActivity)
  const [activeLine, setActiveLine] = useState('')

  const activeSpecKey: null | PetState =
    currentState in PET_SPECS
      ? currentState
      : currentState === 'idle' && currentActivity.awaitingInput
        ? 'waiting'
        : null

  const isContinuallyRotating = activeSpecKey === 'run' || activeSpecKey === 'review'

  useEffect(() => {
    const activeSpec = activeSpecKey ? PET_SPECS[activeSpecKey] : null

    if (!activeSpec) {
      setActiveLine('')
      return
    }

    setActiveLine(prev => selectNonRepeatingLine(activeSpec.lines, prev))

    if (!isContinuallyRotating || activeSpec.lines.length <= 1) {
      return
    }

    const intervalId = window.setInterval(
      () => setActiveLine(prev => selectNonRepeatingLine(activeSpec.lines, prev)),
      2600
    )

    return () => window.clearInterval(intervalId)
  }, [activeSpecKey, isContinuallyRotating])

  const resolvedSpec = activeSpecKey ? PET_SPECS[activeSpecKey] : null

  if (!resolvedSpec) {
    return null
  }

  const GlyphIcon = resolvedSpec.glyph
  const displayText = activeLine || resolvedSpec.lines[0]
  const hasTextContent = Boolean(displayText)

  return (
    <div
      style={{
        alignItems: 'center',
        background: 'var(--ui-bg-elevated)',
        border: '1px solid var(--ui-stroke-secondary)',
        borderRadius: hasTextContent ? 10 : 999,
        boxShadow: '0 4px 14px rgba(0,0,0,0.22)',
        color: 'var(--foreground)',
        display: 'inline-flex',
        fontSize: 11,
        fontWeight: 500,
        gap: hasTextContent ? 5 : 0,
        lineHeight: 1,
        padding: hasTextContent ? '5px 8px' : 5,
        pointerEvents: 'none',
        whiteSpace: 'nowrap'
      }}
    >
      {GlyphIcon && (
        <span style={{ display: 'inline-flex' }}>
          <GlyphIcon
            style={{
              color: resolvedSpec.tone ? TONE_COLOR_MAP[resolvedSpec.tone] : 'currentColor',
              height: 13,
              width: 13
            }}
          />
        </span>
      )}
      {displayText}
    </div>
  )
}
