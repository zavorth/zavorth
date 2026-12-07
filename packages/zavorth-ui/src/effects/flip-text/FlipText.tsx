import { useMemo, type CSSProperties, type ReactElement } from 'react';

/** How one glyph turns: a full rotation on its own axis, staggered across the text. */
export interface FlipTextProps {
  /** The text to render. Every character turns on its own. */
  readonly text: string;
  /** Extra class for the wrapper. */
  readonly className?: string | undefined;
  /** One full turn, in seconds. */
  readonly durationSeconds?: number | undefined;
  /** Delay before the first glyph moves, in seconds. */
  readonly delaySeconds?: number | undefined;
  /** Whether the turn repeats forever. */
  readonly loop?: boolean | undefined;
  /** Whether the delay grows across the text or every glyph moves together. */
  readonly stagger?: boolean | undefined;
}

interface GlyphPlan {
  readonly glyph: string;
  readonly delay: number;
}

/**
 * Reveals a string as a wave of turning glyphs.
 *
 * The text is split once, and the delay of each glyph follows a sine ramp:
 * the beginning of the word turns first, the end follows. The whole effect
 * is CSS, so it costs one style variable per glyph and no frame loop.
 */
export function FlipText({
  text,
  className,
  durationSeconds = 2.2,
  delaySeconds = 0,
  loop = true,
  stagger = true,
}: FlipTextProps): ReactElement {
  const glyphs = useMemo<readonly GlyphPlan[]>(() => {
    const characters = Array.from(text);
    const span = Math.max(1, characters.length);
    return characters.map((glyph, index) => {
      const ramp = Math.sin((index / span) * (Math.PI / 2));
      const delay = stagger ? delaySeconds + ramp * durationSeconds * 0.25 : delaySeconds;
      return { glyph, delay };
    });
  }, [text, durationSeconds, delaySeconds, stagger]);

  const wrapperStyle = {
    '--zv-flip-duration': `${durationSeconds}s`,
    '--zv-flip-iteration': loop ? 'infinite' : '1',
  } as CSSProperties;

  return (
    <span className={['zv-flip-text', className].filter(Boolean).join(' ')} style={wrapperStyle}>
      <span className="zv-flip-text__sr">{text}</span>
      <span className="zv-flip-text__row" aria-hidden="true">
        {glyphs.map((plan, index) => (
          <span
            key={`${plan.glyph}-${index}`}
            className="zv-flip-text__glyph"
            style={{ '--zv-flip-delay': `${plan.delay}s` } as CSSProperties}
          >
            {plan.glyph === ' ' ? '\u00a0' : plan.glyph}
          </span>
        ))}
      </span>
    </span>
  );
}
