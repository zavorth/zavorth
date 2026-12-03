import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type {
  ChangeEvent,
  InputHTMLAttributes,
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement,
} from 'react';
import { Icon } from '../icons/Icon';
import { useTranslator } from '../i18n';
import { cx } from '../utils/cx';
import type { ControlSize } from './controlVariants';
import { controlVariants } from './controlVariants';

export interface SearchFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className' | 'size' | 'onSubmit'> {
  /** Optional accessible label. */
  readonly label?: string;
  /** Sizing variant. Defaults to 'md'. */
  readonly size?: ControlSize;
  /** Callback invoked when the user submits search via Enter key. */
  readonly onSubmit?: (query: string) => void;
  /** Callback invoked when the user clears search via Escape or clear button. */
  readonly onClear?: () => void;
}

/**
 * An accessible search input primitive conforming to WAI-ARIA searchbox pattern.
 *
 * Implements:
 * - Magnifying glass icon indicator
 * - Clear action button that appears only when content is non-empty
 * - Escape key clear handling with onClear callback
 * - Enter key submission with onSubmit callback
 * - Does not accept className.
 */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  {
    label,
    placeholder,
    size = 'md',
    disabled = false,
    value,
    defaultValue,
    onChange,
    onSubmit,
    onClear,
    id,
    ...rest
  },
  forwardedRef
): ReactElement {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const innerRef = useRef<HTMLInputElement | null>(null);
  useImperativeHandle(forwardedRef, () => innerRef.current as HTMLInputElement);

  const t = useTranslator();

  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : ''
  );

  const currentValue = isControlled ? (typeof value === 'string' ? value : String(value ?? '')) : uncontrolledValue;
  const hasValue = currentValue.length > 0;

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    if (!isControlled) {
      setUncontrolledValue(event.target.value);
    }
    onChange?.(event);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!isControlled) {
        setUncontrolledValue('');
      }
      if (innerRef.current) {
        innerRef.current.value = '';
      }
      onClear?.();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      onSubmit?.(currentValue);
    }
  };

  const handleClearClick = (): void => {
    if (!isControlled) {
      setUncontrolledValue('');
    }
    if (innerRef.current) {
      innerRef.current.value = '';
      innerRef.current.focus();
    }
    onClear?.();
  };

  return (
    <div
      className={cx(
        'zv-search-field',
        `zv-search-field--${size}`,
        disabled && 'zv-search-field--disabled'
      )}
    >
      <span className="zv-search-field__icon" aria-hidden="true">
        <Icon name="chrome.search" size={16} />
      </span>
      <input
        ref={innerRef}
        type="search"
        role="searchbox"
        id={controlId}
        disabled={disabled}
        value={value}
        defaultValue={defaultValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder ?? t('common.search')}
        aria-label={label ?? t('common.search')}
        className={cx(
          controlVariants({ size, state: disabled ? 'disabled' : 'default' }),
          'zv-search-field__input'
        )}
        {...rest}
      />
      {hasValue && !disabled && (
        <button
          type="button"
          aria-label={t('action.clearSearch')}
          onClick={handleClearClick}
          className="zv-search-field__clear"
        >
          <Icon name="chrome.x" size={14} />
        </button>
      )}
    </div>
  );
});
