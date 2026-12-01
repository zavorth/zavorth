import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from 'react';
import { useEffect, useRef } from 'react';

/** Focusable element selector conforming to WAI-ARIA modal dialog practices. */
export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface UseModalA11yOptions {
  /** Whether the modal is active and visible. */
  readonly open: boolean;
  /** Ref to the modal dialog/sheet container element. */
  readonly containerRef: RefObject<HTMLElement | null>;
  /** Optional custom portal root element ref or node. */
  readonly portalRef?: RefObject<HTMLElement | null> | undefined;
  /** Optional explicit element ref to receive initial focus upon opening. */
  readonly initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  /** If true, dismissal via Escape key or backdrop click is disabled. */
  readonly persistent?: boolean | undefined;
  /** Callback invoked when dismissal is requested. */
  readonly onClose: () => void;
  /** Optional custom portal container node. Defaults to document.body. */
  readonly portalContainer?: HTMLElement | null | undefined;
}

export interface UseModalA11yReturn {
  /** Keydown handler implementing Escape dismissal and strict Tab / Shift+Tab focus trap. */
  readonly handleKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  /** Pointerdown handler on modal content to guard against drag-to-backdrop dismissals. */
  readonly handleContentPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  /** Pointerdown handler on backdrop scrim. */
  readonly handleBackdropPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  /** Click handler on backdrop scrim. */
  readonly handleBackdropClick: (event: ReactMouseEvent<HTMLElement>) => void;
}

/**
 * Shared modal accessibility hook conforming to WAI-ARIA 1.2 modal requirements.
 *
 * Implements:
 * - Strict focus trap (Tab / Shift+Tab wrap within container; tabIndex={-1} fallback)
 * - Initial focus management (initialFocusRef -> first focusable -> container)
 * - Document sibling inert & aria-hidden trapping with faithful state restoration
 * - Document body scroll locking with faithful restoration
 * - Focus restoration to previously focused element upon close
 * - Pointer drag guard (pointerdown inside content does not dismiss on backdrop release)
 * - Escape key dismissal (unless persistent=true)
 */
export function useModalA11y({
  open,
  containerRef,
  portalRef,
  initialFocusRef,
  persistent = false,
  onClose,
  portalContainer,
}: UseModalA11yOptions): UseModalA11yReturn {
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const isPointerDownOnBackdrop = useRef<boolean>(false);

  // Initial focus management & focus restoration
  useEffect(() => {
    if (!open) {
      if (
        previouslyFocusedElementRef.current &&
        typeof previouslyFocusedElementRef.current.focus === 'function'
      ) {
        previouslyFocusedElementRef.current.focus();
        previouslyFocusedElementRef.current = null;
      }
      return undefined;
    }

    if (typeof document !== 'undefined') {
      previouslyFocusedElementRef.current = document.activeElement as HTMLElement | null;
    }

    // Queue focus to next frame so portal and children are committed
    const rafId = requestAnimationFrame(() => {
      if (!containerRef.current) return;

      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }

      const focusables = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => !el.hasAttribute('disabled') && !el.hasAttribute('aria-hidden'));

      const firstFocusable = focusables[0];
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        containerRef.current.focus();
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [open, initialFocusRef, containerRef]);

  // Manage sibling inert & aria-hidden attributes while modal is open
  useEffect(() => {
    if (!open || typeof document === 'undefined') {
      return undefined;
    }

    const portalEl = portalRef?.current ?? containerRef.current?.parentElement;
    if (!portalEl) return undefined;

    const mountTarget = portalContainer ?? document.body;
    if (!mountTarget) return undefined;

    const originalAttributes = new Map<HTMLElement, { inert: boolean; ariaHidden: string | null }>();
    const siblings = Array.from(mountTarget.children) as HTMLElement[];

    for (const sibling of siblings) {
      if (sibling === portalEl || sibling.contains(portalEl)) {
        continue;
      }
      const tag = sibling.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'link') {
        continue;
      }
      originalAttributes.set(sibling, {
        inert: sibling.hasAttribute('inert') || (sibling as { inert?: boolean }).inert === true,
        ariaHidden: sibling.getAttribute('aria-hidden'),
      });
      sibling.setAttribute('aria-hidden', 'true');
      sibling.setAttribute('inert', '');
      try {
        (sibling as { inert?: boolean }).inert = true;
      } catch {
        // Ignored in environments without HTMLElement.inert support
      }
    }

    return () => {
      for (const [sibling, prev] of originalAttributes.entries()) {
        if (prev.ariaHidden !== null) {
          sibling.setAttribute('aria-hidden', prev.ariaHidden);
        } else {
          sibling.removeAttribute('aria-hidden');
        }
        if (prev.inert) {
          sibling.setAttribute('inert', '');
          try {
            (sibling as { inert?: boolean }).inert = true;
          } catch {
            // Ignored
          }
        } else {
          sibling.removeAttribute('inert');
          try {
            (sibling as { inert?: boolean }).inert = false;
          } catch {
            // Ignored
          }
        }
      }
    };
  }, [open, portalContainer, portalRef, containerRef]);

  // Manage document.body scroll lock while modal is open
  useEffect(() => {
    if (!open || typeof document === 'undefined') {
      return undefined;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Window pointerup listener to ensure pointer-drag guard is cleanly reset
  useEffect(() => {
    const handleGlobalPointerUp = (): void => {
      isPointerDownOnBackdrop.current = false;
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerup', handleGlobalPointerUp);
      return () => {
        window.removeEventListener('pointerup', handleGlobalPointerUp);
      };
    }
    return undefined;
  }, []);

  // Keyboard navigation & strict Focus Trap
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') {
      if (!persistent) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
      return;
    }

    if (event.key === 'Tab') {
      if (!containerRef.current) return;

      const focusables = Array.from(
        containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => !el.hasAttribute('disabled') && !el.hasAttribute('aria-hidden'));

      if (focusables.length === 0) {
        event.preventDefault();
        containerRef.current.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (!first || !last) {
        event.preventDefault();
        containerRef.current.focus();
        return;
      }

      if (event.shiftKey) {
        if (active === first || active === containerRef.current) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
  };

  // Pointer Drag Guard:
  // If user starts pointerdown inside content and releases on backdrop, do NOT dismiss
  const handleBackdropPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.target === event.currentTarget) {
      isPointerDownOnBackdrop.current = true;
    } else {
      isPointerDownOnBackdrop.current = false;
    }
  };

  const handleBackdropClick = (event: ReactMouseEvent<HTMLElement>): void => {
    if (event.target === event.currentTarget && isPointerDownOnBackdrop.current) {
      if (!persistent) {
        onClose();
      }
    }
    isPointerDownOnBackdrop.current = false;
  };

  const handleContentPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    isPointerDownOnBackdrop.current = false;
    event.stopPropagation();
  };

  return {
    handleKeyDown,
    handleContentPointerDown,
    handleBackdropPointerDown,
    handleBackdropClick,
  };
}
