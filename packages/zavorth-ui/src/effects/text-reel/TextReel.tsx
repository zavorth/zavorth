import type { CSSProperties, ReactElement } from 'react';
import { useTextReelMomentum } from './use-text-reel-momentum';

export interface TextReelProps {
  /** Lines that travel through the window, in order. */
  readonly items: readonly string[];
  /** Small caption above the reel. */
  readonly prefix?: string | undefined;
  /** Type size of the travelling lines. */
  readonly fontSize?: string | undefined;
  /** Weight of the travelling lines. */
  readonly fontWeight?: number | undefined;
  /** Height of the whole effect. */
  readonly height?: string | undefined;
  /** Stops the loop while keeping the text rendered. */
  readonly paused?: boolean | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
}

/**
 * A vertical stream of text whose momentum follows the page.
 *
 * Every line is drawn in a column that repeats enough times to cover the
 * window; the column is translated inside one copy's height, so the loop has
 * no seam. Scrolling pushes the stream faster in the direction of the scroll
 * and the speed settles back to a slow cruise on its own.
 */
export function TextReel({
  items,
  prefix,
  fontSize = 'clamp(2rem, 6vw, 4rem)',
  fontWeight = 700,
  height = '100%',
  paused = false,
  className,
  style,
}: TextReelProps): ReactElement | null {
  const { viewportRef, trackRef, contentRef, copies } = useTextReelMomentum(!paused && items.length > 0);

  if (items.length === 0) return null;

  return (
    <div className={['zv-text-reel', className].filter(Boolean).join(' ')} style={{ height, ...style }}>
      {prefix ? <p className="zv-text-reel__prefix">{prefix}</p> : null}
      <div
        ref={viewportRef}
        className="zv-text-reel__viewport"
        style={{ height: `calc(${fontSize} * 2.2)` }}
      >
        <div ref={trackRef} className="zv-text-reel__track" style={{ fontSize, fontWeight }}>
          {Array.from({ length: copies }, (_, copyIndex) => (
            <div
              key={copyIndex}
              ref={copyIndex === 0 ? contentRef : undefined}
              className="zv-text-reel__copy"
              aria-hidden={copyIndex > 0 ? true : undefined}
            >
              {items.map((item, itemIndex) => (
                <div key={`${copyIndex}-${itemIndex}`} className="zv-text-reel__item">
                  {item}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
