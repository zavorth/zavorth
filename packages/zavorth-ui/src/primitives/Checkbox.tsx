import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
} from 'react';
import type {
  InputHTMLAttributes,
  ReactElement,
} from 'react';
import { Icon } from '../icons/Icon';
import { cx } from '../utils/cx';

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  /** Optional visible label next to checkbox. */
  readonly label?: string;
  /** Optional helper text describing the checkbox option. */
  readonly description?: string;
  /** Whether the checkbox is in an indeterminate state. */
  readonly indeterminate?: boolean;
  /** Error text marking the control invalid. */
  readonly error?: string;
}

/**
 * A tri-state accessible checkbox primitive.
 *
 * Uses native `<input type="checkbox">` with custom design token indicators.
 * Does not accept className.
 */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  {
    label,
    description,
    indeterminate = false,
    checked,
    defaultChecked,
    disabled = false,
    error,
    id,
    onChange,
    ...rest
  },
  forwardedRef
): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  const innerRef = useRef<HTMLInputElement | null>(null);
  useImperativeHandle(forwardedRef, () => innerRef.current as HTMLInputElement);

  useEffect(() => {
    if (innerRef.current) {
      innerRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  const ariaDescribedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  // If indeterminate, ARIA standard requires aria-checked="mixed"
  const ariaChecked = indeterminate ? 'mixed' : undefined;

  return (
    <label
      htmlFor={controlId}
      className={cx(
        'zv-checkbox-container',
        disabled && 'zv-checkbox-container--disabled',
        error && 'zv-checkbox-container--error'
      )}
    >
      <input
        ref={innerRef}
        type="checkbox"
        id={controlId}
        checked={checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        onChange={onChange}
        aria-invalid={error ? true : undefined}
        aria-checked={ariaChecked}
        aria-describedby={ariaDescribedBy}
        className="zv-checkbox-input"
        {...rest}
      />
      <span className="zv-checkbox-box" aria-hidden="true">
        {indeterminate ? (
          <Icon name="chrome.minus" size={12} className="zv-checkbox-icon" />
        ) : checked ? (
          <Icon name="chrome.check" size={12} className="zv-checkbox-icon" />
        ) : null}
      </span>
      {(label || description) && (
        <span className="zv-checkbox-content">
          {label && <span className="zv-checkbox-label zv-checkbox__label">{label}</span>}
          {description && (
            <span
              className="zv-checkbox-description zv-checkbox__description"
              id={descriptionId}
            >
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
});
