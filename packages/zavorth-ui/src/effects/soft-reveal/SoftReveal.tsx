import { useEffect, useState, type CSSProperties, type ReactElement } from 'react';

export interface SoftRevealProps {
  /** The line to show. Changing it cross-fades the old line into the new one. */
  readonly text: string;
  /** How long one line takes to leave or arrive, in milliseconds. */
  readonly durationMs?: number | undefined;
  readonly className?: string | undefined;
}

/**
 * A quiet text swap: the leaving line dissolves upward while the arriving one
 * resolves from a slight blur. No spinning, no bounce — the kind of motion a
 * status line can carry for hours without asking for attention.
 */
export function SoftReveal({ text, durationMs = 380, className }: SoftRevealProps): ReactElement {
  const [current, setCurrent] = useState(text);
  const [leaving, setLeaving] = useState<string | null>(null);

  useEffect(() => {
    if (text === current) return;
    setLeaving(current);
    setCurrent(text);
    const timer = setTimeout(() => setLeaving(null), durationMs);
    return () => clearTimeout(timer);
  }, [text, current, durationMs]);

  const style = { '--zv-soft-reveal-duration': `${durationMs}ms` } as CSSProperties;

  return (
    <span className={['zv-soft-reveal', className].filter(Boolean).join(' ')} style={style}>
      {leaving !== null ? (
        <span
          key={`leaving-${leaving}`}
          className="zv-soft-reveal__line zv-soft-reveal__line--leaving"
          aria-hidden="true"
        >
          {leaving}
        </span>
      ) : null}
      <span key={`current-${current}`} className="zv-soft-reveal__line zv-soft-reveal__line--arriving">
        {current}
      </span>
    </span>
  );
}
