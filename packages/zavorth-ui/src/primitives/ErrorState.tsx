import type { HTMLAttributes, ReactElement, ReactNode } from 'react';
import { Icon } from '../icons/Icon';

export interface ErrorStateProps extends Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'title'> {
  /** Headline text or element describing the error condition. */
  readonly title: ReactNode;
  /** Optional secondary explanatory text or element. */
  readonly description?: ReactNode;
  /** Optional custom error icon override. Defaults to 'chrome.alert-circle'. */
  readonly icon?: ReactNode;
  /** Actions area rendered after the description (e.g. retry or navigation buttons). */
  readonly children?: ReactNode;
}

/**
 * A centered error display primitive conforming to design system specifications.
 *
 * Renders standard alert-circle icon in alias danger tone, title, description,
 * and optional action buttons passed as children. Does not accept className.
 */
export function ErrorState({
  title,
  description,
  icon,
  children,
  ...rest
}: ErrorStateProps): ReactElement {
  return (
    <div className="zv-error-state" role="alert" {...rest}>
      <div className="zv-error-state__icon">
        {icon ?? <Icon name="chrome.alert-circle" size={28} />}
      </div>

      {typeof title === 'string' ? (
        <h2 className="zv-error-state__title">{title}</h2>
      ) : (
        title
      )}

      {description ? (
        typeof description === 'string' ? (
          <p className="zv-error-state__description">{description}</p>
        ) : (
          description
        )
      ) : null}

      {children ? (
        <div className="zv-error-state__actions">
          {children}
        </div>
      ) : null}
    </div>
  );
}
