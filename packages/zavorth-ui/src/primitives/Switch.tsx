import {
  forwardRef,
  useId,
} from 'react';
import type {
  InputHTMLAttributes,
  ReactElement,
} from 'react';
import { cx } from '../utils/cx';

export interface SwitchProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> {
  /** Optional visible label next to switch. */
  readonly label?: string;
  /** Optional helper text describing the switch. */
  readonly description?: string;
}

/**
 * A binary toggle switch primitive conforming to WAI-ARIA switch pattern.
 *
 * Backed by a native `<input type="checkbox" role="switch">` for standard form
 * participation while presenting a distinct hardware toggle aesthetic.
 * Does not accept className.
 */
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  {
    label,
    description,
    checked,
    defaultChecked,
    disabled = false,
    id,
    onChange,
    ...rest
  },
  ref
): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;

  const isControlled = checked !== undefined;
  const ariaChecked: 'true' | 'false' | undefined = isControlled ? (checked ? 'true' : 'false') : undefined;

  return (
    <label
      htmlFor={controlId}
      className={cx(
        'zv-switch-container',
        disabled && 'zv-switch-container--disabled'
      )}
    >
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        id={controlId}
        checked={checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        aria-checked={ariaChecked}
        aria-describedby={descriptionId}
        onChange={onChange}
        className="zv-switch-input"
        {...rest}
      />
      <span className="zv-switch-track" aria-hidden="true">
        <span className="zv-switch-thumb" />
      </span>
      {(label || description) && (
        <span className="zv-switch-content">
          {label && <span className="zv-switch-label zv-switch__label">{label}</span>}
          {description && (
            <span className="zv-switch-description zv-switch__description" id={descriptionId}>
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
});
