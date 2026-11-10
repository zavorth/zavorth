import type { HTMLAttributes, ReactElement, ReactNode } from 'react';
import { cx } from '../utils/cx';

/** Semantic weight of a badge. */
export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** Semantic weight. Defaults to `neutral`. */
  readonly tone?: BadgeTone;
  readonly children?: ReactNode;
}

/**
 * A small, quiet piece of metadata.
 *
 * The badge never shouts: it uses a soft surface and a tinted foreground, so
 * a row of badges stays readable.
 */
export function Badge({ tone = 'neutral', className, children, ...rest }: BadgeProps): ReactElement {
  return (
    <span className={cx('zv-badge', `zv-badge--${tone}`, className)} {...rest}>
      {children}
    </span>
  );
}
