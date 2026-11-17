import {
  forwardRef,
  useId,
} from 'react';
import type {
  ReactElement,
  SelectHTMLAttributes,
} from 'react';
import { Icon } from '../icons/Icon';
import { cx } from '../utils/cx';
import type { ControlSize } from './controlVariants';
import { controlVariants } from './controlVariants';

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className' | 'children' | 'size'> {
  /** Visible label rendered above control. */
  readonly label?: string;
  /** Helper text rendered below control. */
  readonly description?: string;
  /** Error text marking the control invalid. */
  readonly error?: string;
  /** Sizing variant of the control. Defaults to 'md'. */
  readonly size?: ControlSize;
  /** Options list for the native select. */
  readonly options: readonly SelectOption[];
  /** Optional placeholder option rendered disabled at top. */
  readonly placeholder?: string;
}

/**
 * A styled native select dropdown primitive conforming to design system specifications.
 *
 * Uses native `<select>` semantics with customized token styling and chevron indicator.
 * Does not accept className.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    description,
    error,
    size = 'md',
    options,
    placeholder,
    disabled = false,
    id,
    value,
    defaultValue,
    onChange,
    ...rest
  },
  ref
): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  const state = disabled ? 'disabled' : error ? 'error' : 'default';
  const ariaDescribedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="zv-form-field">
      {label ? (
        <label className="zv-form-field__label" htmlFor={controlId}>
          {label}
        </label>
      ) : null}
      <div className="zv-select-wrapper">
        <select
          ref={ref}
          id={controlId}
          disabled={disabled}
          value={value}
          defaultValue={defaultValue}
          onChange={onChange}
          aria-invalid={error ? true : undefined}
          aria-describedby={ariaDescribedBy}
          className={cx(
            controlVariants({ size, state }),
            'zv-select'
          )}
          {...rest}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <span className="zv-select-chevron zv-select__chevron" aria-hidden="true">
          <Icon name="chrome.chevron-down" size={14} />
        </span>
      </div>
      {error ? (
        <span className="zv-form-field__error" id={errorId} role="alert">
          {error}
        </span>
      ) : null}
      {description ? (
        <span className="zv-form-field__description" id={descriptionId}>
          {description}
        </span>
      ) : null}
    </div>
  );
});
