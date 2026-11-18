import { useEffect, useState, type ReactElement } from 'react';

const BRAILLE_SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;

export interface GlyphSpinnerProps {
  readonly frames?: readonly string[] | undefined;
  readonly intervalMs?: number | undefined;
  readonly label?: string | undefined;
  readonly className?: string | undefined;
}

/**
 * Text glyph animation cycling through braille or ascii characters.
 */
export function GlyphSpinner({
  frames = BRAILLE_SPINNER_FRAMES,
  intervalMs = 80,
  label = 'Loading...',
  className,
}: GlyphSpinnerProps): ReactElement {
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    if (frames.length === 0) return;
    const timer = setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % frames.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [frames, intervalMs]);

  const glyph = frames[frameIndex] ?? '';

  return (
    <span
      className={className}
      role="status"
      aria-label={label}
      style={{
        display: 'inline-block',
        fontFamily: 'var(--zv-font-mono)',
        userSelect: 'none',
      }}
    >
      {glyph}
    </span>
  );
}
