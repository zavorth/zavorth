export type ControlSize = 'sm' | 'md' | 'lg';
export type ControlState = 'default' | 'hover' | 'focus' | 'disabled' | 'error' | 'success';

export interface ControlVariantOptions {
  readonly size?: ControlSize;
  readonly state?: ControlState;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
}

/**
 * Pure function providing canonical CSS classes for design system form controls.
 */
export function controlVariants(options?: ControlVariantOptions): string {
  const size = options?.size ?? 'md';
  const effectiveState = options?.disabled ? 'disabled' : (options?.state ?? 'default');

  const classes: string[] = ['zv-control', `zv-control--${size}`];

  if (effectiveState !== 'default') {
    classes.push(`zv-control--${effectiveState}`);
  }
  if (options?.fullWidth) {
    classes.push('zv-control--full-width');
  }

  return classes.join(' ');
}
