import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';

/** Props shared by every native Prism template renderer. */
export interface NativeRendererProps {
  readonly widget: DesktopWidgetSpec;
  readonly onSendIntent: (prompt: string) => void;
}

/** Props for renderers that can open a media lightbox. */
export interface NativeMediaRendererProps extends NativeRendererProps {
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
}

/** Attribute marking option buttons that participate in arrow-key navigation. */
export const PRISM_OPTION_ATTRIBUTE = 'data-prism-option';

/**
 * Arrow/Home/End navigation for an option list: moves focus between the
 * `[data-prism-option]` buttons inside the event's container. Letter/number
 * shortcuts are left to the decision surfaces; this is focus movement only,
 * never selection (Space/Enter on a focused button still activate it).
 */
export function handlePrismOptionKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
  const key = event.key;
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') {
    return;
  }
  const container = event.currentTarget;
  const options = Array.from(container.querySelectorAll<HTMLButtonElement>(`[${PRISM_OPTION_ATTRIBUTE}]:not([disabled])`));
  if (options.length === 0) return;
  const currentIndex = options.findIndex((option) => option === document.activeElement);
  let nextIndex = currentIndex;
  if (key === 'Home') nextIndex = 0;
  else if (key === 'End') nextIndex = options.length - 1;
  else if (key === 'ArrowDown' || key === 'ArrowRight') nextIndex = currentIndex < 0 ? 0 : Math.min(options.length - 1, currentIndex + 1);
  else nextIndex = currentIndex < 0 ? options.length - 1 : Math.max(0, currentIndex - 1);
  event.preventDefault();
  options[nextIndex]?.focus();
}
