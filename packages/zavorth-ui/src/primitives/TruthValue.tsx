import type { ReactElement, ReactNode } from 'react';
import type { Truth } from '../truth';
import { Badge } from './Badge';
import { cx } from '../utils/cx';

export interface TruthValueLabels {
  readonly stale?: string;
  readonly retry?: string;
  readonly needsSetup?: string;
  readonly unavailable?: string;
  readonly error?: string;
}

export interface TruthValueProps<T> {
  readonly truth: Truth<T>;
  /** Renders only the states that carry a value. */
  readonly children: (value: T) => ReactNode;
  readonly labels?: TruthValueLabels;
  readonly className?: string;
}

const DEFAULT_LABELS: Required<TruthValueLabels> = {
  stale: 'Stale',
  retry: 'Retry',
  needsSetup: 'Setup required',
  unavailable: 'Unavailable',
  error: 'Error',
};

/**
 * Renders a `Truth<T>` consistently.
 *
 * Live values render exactly their children. Cached values render their
 * children plus a stale badge when needed. Non-values render an explicit
 * status with the reason the caller supplied, so the UI never invents a
 * placeholder value to fill the space.
 */
export function TruthValue<T>({
  truth,
  children,
  labels,
  className,
}: TruthValueProps<T>): ReactElement {
  const resolved = { ...DEFAULT_LABELS, ...labels };

  switch (truth.state) {
    case 'live':
      return <>{children(truth.value)}</>;

    case 'cached':
      return (
        <div data-truth-state="cached" className={cx('zv-truth', className)}>
          <div className="zv-truth__value">{children(truth.value)}</div>
          {truth.stale && <Badge tone="warning">{resolved.stale}</Badge>}
        </div>
      );

    case 'needs-setup':
      return (
        <div
          role="status"
          data-truth-state="needs-setup"
          className={cx('zv-truth', 'zv-truth--needs-setup', className)}
        >
          <span className="zv-truth__label">{resolved.needsSetup}</span>
          <span>{truth.reason}</span>
          <span className="zv-truth__action">{truth.action}</span>
        </div>
      );

    case 'unavailable':
      return (
        <div
          role="status"
          data-truth-state="unavailable"
          className={cx('zv-truth', 'zv-truth--unavailable', className)}
        >
          <span className="zv-truth__label">{resolved.unavailable}</span>
          <span>{truth.reason}</span>
          {truth.retry && (
            <button type="button" className="zv-truth__retry" onClick={truth.retry}>
              {resolved.retry}
            </button>
          )}
        </div>
      );

    case 'error':
      return (
        <div
          role="alert"
          data-truth-state="error"
          className={cx('zv-truth', 'zv-truth--error', className)}
        >
          <span className="zv-truth__label">{resolved.error}</span>
          <span>{truth.message}</span>
          {truth.retry && (
            <button type="button" className="zv-truth__retry" onClick={truth.retry}>
              {resolved.retry}
            </button>
          )}
        </div>
      );
  }
}
