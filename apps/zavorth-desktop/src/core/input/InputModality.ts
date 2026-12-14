/**
 * Last-operator-input modality tracker (keyboard vs pointer), ported
 * from the legacy lib. Capture-phase listeners record the most recent
 * real input kind; programmatic focus restores (menus, dialogs) would
 * otherwise leave Chromium in keyboard modality and resurrect tooltips
 * or focus rings after a pointer pick. Consumers read
 * `lastInputModality()` at decision time.
 */

export type InputModality = 'keyboard' | 'pointer';

let currentModality: InputModality = 'keyboard';
let initialized = false;

/** Start tracking. Idempotent; safe to call from every window entry. */
export function initializeInputModality(): void {
  if (initialized || typeof document === 'undefined') {
    return;
  }
  initialized = true;

  document.addEventListener(
    'pointerdown',
    () => {
      currentModality = 'pointer';
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    'keydown',
    () => {
      currentModality = 'keyboard';
    },
    { capture: true, passive: true },
  );
}

export function lastInputModality(): InputModality {
  return currentModality;
}

/** Test seam: reset the tracker between cases. */
export function resetInputModalityForTests(): void {
  currentModality = 'keyboard';
}
