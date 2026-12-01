import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
} from 'react';
import type {
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement,
  ReactNode,
} from 'react';
import { cx } from '../utils/cx';
import type { ControlSize } from './controlVariants';

export interface SegmentedControlOption<T extends string = string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  /** Current selected value. */
  readonly value: T;
  /** Callback invoked when selection changes. */
  readonly onChange: (value: T) => void;
  /** Available segments. */
  readonly options: readonly SegmentedControlOption<T>[];
  /** Accessible label for the radiogroup. */
  readonly label?: string;
  /** Sizing variant. Defaults to 'md'. */
  readonly size?: ControlSize;
  /** Whether the entire control is disabled. */
  readonly disabled?: boolean;
  /** Optional custom ID. */
  readonly id?: string;
  /** Optional form field name. */
  readonly name?: string;
}

/**
 * A segmented radio control primitive for selecting a single option from a set.
 *
 * Implements WAI-ARIA radiogroup pattern with arrow key roving navigation.
 * Does not accept className.
 */
export const SegmentedControl = forwardRef(function SegmentedControl<T extends string = string>(
  {
    value,
    onChange,
    options,
    label,
    size = 'md',
    disabled = false,
    id,
    name,
  }: SegmentedControlProps<T>,
  forwardedRef: React.ForwardedRef<HTMLDivElement>
): ReactElement {
  const generatedId = useId();
  const groupId = id ?? generatedId;
  const innerRef = useRef<HTMLDivElement | null>(null);
  useImperativeHandle(forwardedRef, () => innerRef.current as HTMLDivElement);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;

    const enabledOptions = options.filter((opt) => !opt.disabled);
    if (enabledOptions.length === 0) return;

    const currentIndex = enabledOptions.findIndex((opt) => opt.value === value);

    let nextValue: T | null = null;

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % enabledOptions.length;
      nextValue = enabledOptions[nextIndex]?.value ?? null;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIndex = currentIndex === -1 ? enabledOptions.length - 1 : (currentIndex - 1 + enabledOptions.length) % enabledOptions.length;
      nextValue = enabledOptions[nextIndex]?.value ?? null;
    } else if (event.key === 'Home') {
      event.preventDefault();
      nextValue = enabledOptions[0]?.value ?? null;
    } else if (event.key === 'End') {
      event.preventDefault();
      nextValue = enabledOptions[enabledOptions.length - 1]?.value ?? null;
    }

    if (nextValue !== null && nextValue !== value) {
      onChange(nextValue);
      const radio = innerRef.current?.querySelector<HTMLElement>(`[data-value="${nextValue}"]`);
      radio?.focus();
    }
  };

  return (
    <div
      ref={innerRef}
      id={groupId}
      role="radiogroup"
      aria-label={label ?? name}
      className={cx(
        'zv-segmented-control',
        `zv-segmented-control--${size}`,
        disabled && 'zv-segmented-control--disabled'
      )}
      onKeyDown={handleKeyDown}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        const isDisabled = disabled || Boolean(option.disabled);

        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            data-value={option.value}
            aria-checked={isSelected ? 'true' : 'false'}
            aria-disabled={isDisabled ? 'true' : undefined}
            disabled={isDisabled}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => {
              if (!isDisabled && option.value !== value) {
                onChange(option.value);
              }
            }}
            className={cx(
              'zv-segmented-control__item',
              isSelected && 'zv-segmented-control__item--selected',
              isDisabled && 'zv-segmented-control__item--disabled'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}) as <T extends string = string>(
  props: SegmentedControlProps<T> & { ref?: React.ForwardedRef<HTMLDivElement> }
) => ReactElement;
