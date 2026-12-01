import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
} from 'react';
import type {
  ChangeEvent,
  ReactElement,
  TextareaHTMLAttributes,
} from 'react';
import { cx } from '../utils/cx';
import type { ControlSize } from './controlVariants';
import { controlVariants } from './controlVariants';

export interface TextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className' | 'size'> {
  /** Visible label rendered above control. */
  readonly label?: string;
  /** Helper text rendered below control. */
  readonly description?: string;
  /** Error text marking the control invalid. */
  readonly error?: string;
  /** Sizing variant of the control. Defaults to 'md'. */
  readonly size?: ControlSize;
  /** Whether the textarea automatically expands with content height. Defaults to false. */
  readonly autoResize?: boolean;
}

/**
 * A multi-line text input control conforming to design system specifications.
 *
 * Replaces hardcoded classes with canonical design tokens and guarantees
 * accessible labeling and description association. Does not accept className.
 */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    label,
    description,
    error,
    size = 'md',
    autoResize = false,
    rows = 3,
    disabled = false,
    id,
    value,
    defaultValue,
    onChange,
    ...rest
  },
  forwardedRef
): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  useImperativeHandle(forwardedRef, () => innerRef.current as HTMLTextAreaElement);

  const resize = useCallback(() => {
    if (!autoResize || !innerRef.current) return;
    innerRef.current.style.height = 'auto';
    innerRef.current.style.height = `${innerRef.current.scrollHeight}px`;
  }, [autoResize]);

  useEffect(() => {
    resize();
  }, [value, defaultValue, resize]);

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
    onChange?.(event);
    resize();
  };

  const state = disabled ? 'disabled' : error ? 'error' : 'default';
  const ariaDescribedBy = [descriptionId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="zv-form-field">
      {label ? (
        <label className="zv-form-field__label" htmlFor={controlId}>
          {label}
        </label>
      ) : null}
      <textarea
        ref={innerRef}
        id={controlId}
        rows={rows}
        disabled={disabled}
        value={value}
        defaultValue={defaultValue}
        onChange={handleChange}
        aria-invalid={error ? true : undefined}
        aria-describedby={ariaDescribedBy}
        className={cx(
          controlVariants({ size, state }),
          'zv-textarea'
        )}
        {...rest}
      />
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
