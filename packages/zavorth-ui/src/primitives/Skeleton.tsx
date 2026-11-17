import type { HTMLAttributes, ReactElement } from 'react';
import { prefersReducedMotion } from '../motion';
import { cx } from '../utils/cx';

export type SkeletonVariant = 'text' | 'rect' | 'circle';

export interface SkeletonProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'> {
  /** Visual shape variant of the placeholder. Defaults to 'rect'. */
  readonly variant?: SkeletonVariant;
  /** Number of lines to render when variant is 'text'. Defaults to 1. */
  readonly lines?: number;
}

/**
 * A decorative placeholder shimmer primitive conforming to design system tokens.
 *
 * Guaranteed to be `aria-hidden="true"` so decorative placeholders never pollute
 * the accessibility tree. Does not accept className.
 */
export function Skeleton({
  variant = 'rect',
  lines = 1,
  ...rest
}: SkeletonProps): ReactElement {
  const isReducedMotion = prefersReducedMotion();

  if (variant === 'text' && lines > 1) {
    return (
      <div
        aria-hidden="true"
        className="zv-skeleton-group"
        {...rest}
      >
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className={cx(
              'zv-skeleton',
              'zv-skeleton--text',
              isReducedMotion && 'zv-skeleton--reduced-motion'
            )}
            style={idx === lines - 1 ? { width: '75%' } : undefined}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cx(
        'zv-skeleton',
        `zv-skeleton--${variant}`,
        isReducedMotion && 'zv-skeleton--reduced-motion'
      )}
      {...rest}
    />
  );
}
