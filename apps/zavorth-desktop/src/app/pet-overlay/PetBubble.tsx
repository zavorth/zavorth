import { useStore } from '@nanostores/react';
import { IconAlertCircle, IconClock } from '@tabler/icons-react';
import { type ComponentType, useEffect, useState } from 'react';
import { $petActivity, $petState, type PetState } from './pet-state';

type Tone = 'error' | 'wait';

interface Spec {
  readonly lines: readonly string[];
  readonly glyph?: ComponentType<{ style?: React.CSSProperties }>;
  readonly tone?: Tone;
}

const SPECS: Partial<Record<PetState, Spec>> = {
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
      'hammering away…',
    ],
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
      'hmm…',
    ],
  },
  failed: {
    glyph: IconAlertCircle,
    lines: ['hit a snag', 'welp', 'that broke', 'oof', 'snagged'],
    tone: 'error',
  },
  waiting: {
    glyph: IconClock,
    lines: ['your turn', 'all yours', 'over to you', 'ball’s in your court', 'awaiting orders'],
    tone: 'wait',
  },
};

const TONE_COLOR: Record<Tone, string> = {
  error: 'var(--ui-red)',
  wait: 'var(--ui-yellow)',
};

function pick(lines: readonly string[], prev: string): string {
  if (lines.length <= 1) {
    return lines[0] ?? '';
  }

  let next = prev;
  while (next === prev) {
    next = lines[Math.floor(Math.random() * lines.length)] ?? '';
  }
  return next;
}

export function PetBubble() {
  const state = useStore($petState);
  const activity = useStore($petActivity);
  const [line, setLine] = useState('');

  const specKey: null | PetState =
    state in SPECS ? state : state === 'idle' && activity.awaitingInput ? 'waiting' : null;

  const rotating = specKey === 'run' || specKey === 'review';

  useEffect(() => {
    const spec = specKey ? SPECS[specKey] : null;
    if (!spec) {
      setLine('');
      return;
    }

    setLine((prev) => pick(spec.lines, prev));

    if (!rotating || spec.lines.length <= 1) {
      return;
    }

    const id = window.setInterval(() => setLine((prev) => pick(spec.lines, prev)), 2600);
    return () => window.clearInterval(id);
  }, [specKey, rotating]);

  const spec = specKey ? SPECS[specKey] : null;
  if (!spec) {
    return null;
  }

  const Glyph = spec.glyph;
  const text = line || spec.lines[0] || '';
  const hasText = Boolean(text);

  return (
    <div
      data-testid="pet-bubble"
      style={{
        alignItems: 'center',
        background: 'var(--ui-bg-elevated)',
        border: '1px solid var(--ui-stroke-secondary)',
        borderRadius: hasText ? 10 : 999,
        boxShadow: '0 4px 14px rgba(0,0,0,0.22)',
        color: 'var(--foreground)',
        display: 'inline-flex',
        fontSize: 11,
        fontWeight: 500,
        gap: hasText ? 5 : 0,
        lineHeight: 1,
        padding: hasText ? '5px 8px' : 5,
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {Glyph && (
        <span style={{ display: 'inline-flex' }}>
          <Glyph
            style={{
              color: spec.tone ? TONE_COLOR[spec.tone] : 'currentColor',
              height: 13,
              width: 13,
            }}
          />
        </span>
      )}
      {hasText && <span>{text}</span>}
    </div>
  );
}
