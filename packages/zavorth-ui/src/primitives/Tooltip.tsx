import type { ReactElement } from 'react';
import { useId, useState } from 'react';
import { cx } from '../utils/cx';

/** Where the tooltip is anchored relative to its trigger. */
export type TooltipPlacement = 'top' | 'bottom';

export interface TooltipProps {
  /** The text shown in the tooltip. */
  readonly label: string;
  /** The element the tooltip describes. */
  readonly children: ReactElement;
  /** Placement relative to the trigger. Defaults to `top`. */
  readonly placement?: TooltipPlacement;
}

/**
 * A short explanation attached to a control.
 *
 * The tooltip opens on hover and on keyboard focus, and closes on escape. It
 * never traps the pointer: the content itself is not interactive.
 */
export function Tooltip({ label, children, placement = 'top' }: TooltipProps): ReactElement {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();

  const placementClass = placement === 'bottom' ? 'zv-tooltip__content--bottom' : 'zv-tooltip__content--top';

  return (
    <span
      className="zv-tooltip"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setVisible(false);
        }
      }}
    >
      {children}
      {visible ? (
        <span id={tooltipId} role="tooltip" className={cx('zv-tooltip__content', placementClass)} data-zv-motion="animating">
          {label}
        </span>
      ) : null}
    </span>
  );
}
