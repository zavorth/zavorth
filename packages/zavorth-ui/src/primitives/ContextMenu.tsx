import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  ReactNode,
} from 'react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../motion';
import { cx } from '../utils/cx';
import { resolveMotionDurationFastMs } from './Dialog';
import { usePortalContainer } from './portal-context';
import type { VirtualPoint } from './useAnchoredPosition';
import { useAnchoredPosition } from './useAnchoredPosition';

export interface ContextMenuProps {
  /** The child surface that triggers the context menu on right click or Shift+F10. */
  readonly children: ReactNode;
  /** Menu items and separators (MenuItem, MenuSeparator) displayed when opened. */
  readonly items: ReactNode;
  /** Callback invoked when the menu opens or closes. */
  readonly onOpenChange?: (open: boolean) => void;
  /** Accessible label for the menu. */
  readonly label?: string;
  /**
   * Optional custom duration of the exit transition in milliseconds.
   * If omitted, dynamically resolved from `--zv-motion-duration-fast` (110ms default).
   */
  readonly exitDurationMs?: number;
}

/**
 * A floating context menu primitive triggered on right-click or Shift+F10.
 *
 * Implements:
 * - Virtual coordinate anchoring on right click ({ x: clientX, y: clientY })
 * - Keyboard context menu support (Shift+F10 and ContextMenu key on focused element)
 * - WAI-ARIA role="menu" with roving arrow navigation (ArrowDown, ArrowUp, Home, End)
 * - Dismissal via Escape or outside click, restoring focus to originating element
 * - Reuses MenuItem and MenuSeparator for design system uniformity
 */
export function ContextMenu({
  children,
  items,
  onOpenChange,
  label,
  exitDurationMs,
}: ContextMenuProps): ReactElement {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isRendered, setIsRendered] = useState<boolean>(false);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [anchor, setAnchor] = useState<HTMLElement | VirtualPoint | null>(null);

  const menuId = useId();
  const triggerContainerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const originatingElementRef = useRef<HTMLElement | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const contextPortalContainer = usePortalContainer();
  const mountTarget = contextPortalContainer ?? (typeof document !== 'undefined' ? document.body : null);

  const setOpenState = useCallback(
    (next: boolean) => {
      setIsOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange]
  );

  const close = useCallback(() => {
    setOpenState(false);
    if (originatingElementRef.current && typeof originatingElementRef.current.focus === 'function') {
      originatingElementRef.current.focus();
    }
  }, [setOpenState]);

  // Handle open / exit animation lifecycle
  useEffect(() => {
    if (isOpen) {
      if (exitTimerRef.current !== null) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      setIsRendered(true);
      setIsExiting(false);
      return undefined;
    }

    if (isRendered && !isExiting) {
      const resolvedExitDuration = exitDurationMs ?? resolveMotionDurationFastMs();
      const duration = prefersReducedMotion() ? 0 : resolvedExitDuration;
      if (duration === 0) {
        setIsExiting(false);
        setIsRendered(false);
        return undefined;
      }

      setIsExiting(true);
      exitTimerRef.current = setTimeout(() => {
        setIsExiting(false);
        setIsRendered(false);
        exitTimerRef.current = null;
      }, duration);
    }

    return () => {
      if (exitTimerRef.current !== null) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [isOpen, isRendered, isExiting, exitDurationMs]);

  // Position calculation
  const { x, y } = useAnchoredPosition({
    reference: anchor,
    contentRef: menuRef,
    side: 'bottom',
    align: 'start',
    offset: 2,
    open: isRendered,
  });

  // Focus management: focus first menu item upon open
  useEffect(() => {
    if (!isOpen || !isRendered) return;

    const rafId = requestAnimationFrame(() => {
      if (!menuRef.current) return;
      const firstItem = menuRef.current.querySelector<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"]):not([disabled])'
      );
      if (firstItem) {
        firstItem.focus();
      } else {
        menuRef.current.focus();
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isOpen, isRendered]);

  // Outside pointerdown dismissal
  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) {
        return;
      }
      close();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, close]);

  // Context menu trigger (mouse right click)
  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.stopPropagation();

    originatingElementRef.current = (document.activeElement as HTMLElement) ?? (event.target as HTMLElement);
    setAnchor({ x: event.clientX, y: event.clientY });
    setOpenState(true);
  };

  // Keyboard navigation on trigger area (Shift+F10 or ContextMenu key)
  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      event.stopPropagation();

      const activeEl = (document.activeElement as HTMLElement) ?? triggerContainerRef.current;
      originatingElementRef.current = activeEl;
      if (activeEl) {
        setAnchor(activeEl);
      }
      setOpenState(true);
    }
  };

  // Keyboard roving focus inside menu
  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }

    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([aria-disabled="true"]):not([disabled])'
      ) ?? []
    );

    if (items.length === 0) return;

    const currentIndex = items.findIndex((item) => item === document.activeElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIndex = currentIndex === -1 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleMenuClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[role="menuitem"]')) {
      close();
    }
  };

  const menuPortal = isRendered && mountTarget ? (
    createPortal(
      <div
        id={menuId}
        ref={menuRef}
        role="menu"
        aria-label={label}
        tabIndex={-1}
        className={cx(
          'zv-menu__content',
          'zv-context-menu',
          isExiting && 'zv-menu__content--exiting'
        )}
        style={{
          left: `${x}px`,
          top: `${y}px`,
        }}
        onKeyDown={handleMenuKeyDown}
        onClick={handleMenuClick}
      >
        {items}
      </div>,
      mountTarget
    )
  ) : null;

  return (
    <div
      ref={triggerContainerRef}
      onContextMenu={handleContextMenu}
      onKeyDown={handleTriggerKeyDown}
    >
      {children}
      {menuPortal}
    </div>
  );
}
