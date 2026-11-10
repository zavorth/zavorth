import type { InputHTMLAttributes, ReactElement } from 'react';
import { useId } from 'react';
import { cx } from '../utils/cx';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Visible label. When absent the control still needs an `aria-label`. */
  readonly label?: string;
  /** Helper text rendered under the control. */
  readonly description?: string;
  /** Error text. Replaces the description and marks the control invalid. */
  readonly error?: string;
}

/**
 * A single-line text control.
 *
 * The label, the description and the error are owned by the component so that
 * a host cannot accidentally render an input nobody can name.
 */
export function Input({
  label,
  description,
  error,
  className,
  id,
  ...rest
}: InputProps): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  return (
    <div className={cx('zv-input', className)}>
      {label ? (
        <label className="zv-input__label" htmlFor={controlId}>
          {label}
        </label>
      ) : null}
      <input
        id={controlId}
        className="zv-input__control"
        aria-invalid={error ? true : undefined}
        aria-describedby={cx(descriptionId, errorId) || undefined}
        {...rest}
      />
      {error ? (
        <span className="zv-input__error" id={errorId}>
          {error}
        </span>
      ) : description ? (
        <span className="zv-input__description" id={descriptionId}>
          {description}
        </span>
      ) : null}
    </div>
  );
}
