import React from 'react';

export interface SwitchControlProps {
  readonly checked: boolean;
  readonly onToggle: () => void;
  readonly ariaLabel: string;
  readonly testId: string;
}

/**
 * The settings switch. One visual language for every boolean preference, so a
 * panel never grows a second kind of toggle.
 */
export const SwitchControl: React.FC<SwitchControlProps> = ({
  checked,
  onToggle,
  ariaLabel,
  testId,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    data-testid={testId}
    onClick={onToggle}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
      checked ? 'bg-zv-accent-solid border-zv-accent-solid' : 'bg-zv-sunken border-zv-line'
    }`}
  >
    <span
      className={`inline-block size-3.5 rounded-full bg-zv-surface shadow-xs transition-transform ${
        checked ? 'translate-x-4' : 'translate-x-0.5'
      }`}
    />
  </button>
);
