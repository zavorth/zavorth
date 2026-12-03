import type { HTMLAttributes, ReactElement, ReactNode } from 'react';
import { cx } from '../utils/cx';

const COMPACT_KEY_PATTERN = /^[\p{L}\p{N}⌘⌥⇧⌃↵⇥⌫↑↓←→@/?]$/u;

export interface KbdProps extends Omit<HTMLAttributes<HTMLElement>, 'className'> {
  /** The key string or symbol to display. */
  readonly children: ReactNode;
}

/**
 * A native keyboard indicator primitive for rendering keyboard keys and shortcuts.
 *
 * Implements compact aspect ratio for single characters and symbols, and minimum
 * width token constraint. Does not accept className.
 */
export function Kbd({ children, ...rest }: KbdProps): ReactElement {
  const labelText = typeof children === 'string' ? children.trim() : '';
  const isCompact = labelText.length > 0 && COMPACT_KEY_PATTERN.test(labelText);

  return (
    <kbd
      className={cx(
        'zv-kbd',
        isCompact && 'zv-kbd--compact'
      )}
      {...rest}
    >
      {children}
    </kbd>
  );
}

export interface KbdGroupProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'className' | 'children'> {
  /** Ordered list of keys in the group. */
  readonly keys: readonly string[];
}

/**
 * A sequence of keyboard indicators with an accessible space-separated `aria-label`.
 *
 * Does not accept className.
 */
export function KbdGroup({ keys, ...rest }: KbdGroupProps): ReactElement {
  return (
    <span
      role="group"
      aria-label={keys.join(' ')}
      className="zv-kbd-group"
      {...rest}
    >
      {keys.map((key, index) => (
        <Kbd key={`${key}-${index}`}>{key}</Kbd>
      ))}
    </span>
  );
}

export interface KbdComboProps extends Omit<KbdGroupProps, 'keys'> {
  /** String combo delimited by '+' (e.g. 'Ctrl+Shift+P' or '⌘+K'). */
  readonly combo: string;
}

/**
 * Splits a '+' delimited shortcut combination into an accessible `KbdGroup`.
 *
 * Does not accept className.
 */
export function KbdCombo({ combo, ...rest }: KbdComboProps): ReactElement {
  const keys = combo
    .split('+')
    .map((k) => k.trim())
    .filter(Boolean);

  return <KbdGroup keys={keys} {...rest} />;
}
