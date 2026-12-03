import type { HTMLAttributes, ReactElement } from 'react';

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className' | 'title'> {
  /** Mandatory title string describing the empty view. */
  readonly title: string;
  /** Optional secondary description explaining context or how to populate the view. */
  readonly description?: string;
}

/**
 * A centered empty-state display primitive conforming to design system specifications.
 *
 * Does not accept className, action slots, or decorative illustrations.
 */
export function EmptyState({
  title,
  description,
  ...rest
}: EmptyStateProps): ReactElement {
  return (
    <div className="zv-empty-state" {...rest}>
      <div className="zv-empty-state__container">
        <div className="zv-empty-state__title">{title}</div>
        {description && (
          <div className="zv-empty-state__description">{description}</div>
        )}
      </div>
    </div>
  );
}
