import type { ButtonHTMLAttributes, ReactElement, Ref } from 'react';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/registry';
import { cx } from '../utils/cx';

/** Visual weight of a button. */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

/** Physical size of a button. */
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Optional ref forwarded to underlying HTML button element. */
  readonly ref?: Ref<HTMLButtonElement>;
  /** Visual weight. Defaults to `secondary`. */
  readonly variant?: ButtonVariant;
  /** Physical size. Defaults to `md`. */
  readonly size?: ButtonSize;
  /** Icon rendered before the label. */
  readonly iconStart?: IconName;
  /** Icon rendered after the label. */
  readonly iconEnd?: IconName;
  /** Replaces the label with a spinner and blocks interaction. */
  readonly loading?: boolean;
  /** Stretches the button to the width of its container. */
  readonly fullWidth?: boolean;
  /** Accessible name, required when the button renders an icon only. */
  readonly label?: string;
}

/**
 * The one button of the product.
 *
 * Every surface that needs a button uses this component, so that a primary
 * action looks and behaves the same in the desktop and in the dashboard.
 */
export function Button({
  ref,
  variant = 'secondary',
  size = 'md',
  iconStart,
  iconEnd,
  loading = false,
  fullWidth = false,
  label,
  className,
  children,
  disabled,
  type,
  ...rest
}: ButtonProps): ReactElement {
  const isDisabled = disabled === true || loading;

  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      className={cx(
        'zv-button',
        `zv-button--${variant}`,
        `zv-button--${size}`,
        fullWidth && 'zv-button--full-width',
        className,
      )}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-label={label}
      {...rest}
    >
      {loading ? <span className="zv-button__spinner" aria-hidden="true" /> : null}
      {!loading && iconStart ? <Icon name={iconStart} size={size === 'sm' ? 13 : 15} /> : null}
      {children}
      {!loading && iconEnd ? <Icon name={iconEnd} size={size === 'sm' ? 13 : 15} /> : null}
    </button>
  );
}
