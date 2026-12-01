import type { ReactElement } from 'react';
import { Icon, type IconProps } from '../icons/Icon';
import { cx } from '../utils/cx';

export type IconAnimationVariant = 'spin' | 'pulse' | 'bounce' | 'pop';

export interface AnimatedIconProps extends IconProps {
  readonly animate?: IconAnimationVariant | undefined;
}

/**
 * Visual icon wrapper applying design system CSS keyframe utilities.
 */
export function AnimatedIcon({
  name,
  size = 16,
  stroke = 1.75,
  animate,
  className,
  label,
}: AnimatedIconProps): ReactElement {
  const animClass = animate ? `zv-animate-${animate}` : undefined;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      className={cx(animClass, className)}
    >
      <Icon
        name={name}
        size={size}
        stroke={stroke}
        {...(label !== undefined ? { label } : {})}
      />
    </span>
  );
}
