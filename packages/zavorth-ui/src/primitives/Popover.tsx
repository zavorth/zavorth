import type {
  HTMLAttributes,
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement,
  ReactNode,
  Ref,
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
import type { AnchoredAlign, AnchoredSide } from './useAnchoredPosition';
import { useAnchoredPosition } from './useAnchoredPosition';

export interface PopoverTriggerProps<T extends HTMLElement = HTMLButtonElement> {
  readonly id: string;
  readonly onClick: () => void;
  readonly 'aria-haspopup': 'dialog';
  readonly 'aria-expanded': boolean;
  readonly 'aria-controls': string;
  readonly ref: Ref<T>;
}

export interface PopoverProps<T extends HTMLElement = HTMLButtonElement>
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Controlled open state. */
  readonly open?: boolean;
  /** Initial open state when uncontrolled. */
  readonly defaultOpen?: boolean;
  /** Callback invoked when open state changes. */
  readonly onOpenChange?: (open: boolean) => void;
  /** Trigger render function receiving accessibility and interaction props. */
  readonly trigger?: (props: PopoverTriggerProps<T>) => ReactElement;
  /** Preferred placement side relative to trigger. Defaults to 'bottom'. */
  readonly side?: AnchoredSide;
  /** Alignment on cross-axis relative to trigger. Defaults to 'start'. */
  readonly align?: AnchoredAlign;
  /** Distance in pixels between anchor trigger and popover. Defaults to 8. */
  readonly offset?: number;
  /**
   * Optional custom duration of the exit transition in milliseconds.
   * If omitted, dynamically resolved from `--zv-motion-duration-fast` (110ms default).
   */
  readonly exitDurationMs?: number;
  /** Custom portal container node. Defaults to PortalProvider or document.body. */
  readonly portalContainer?: HTMLElement | null;
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * A non-modal floating popover primitive anchored to a trigger element.
 *
 * Implements:
 * - Dynamic collision-aware positioning (flip / shift / clamp)
 * - WAI-ARIA dialog semantics without modal locking (no focus trap, no sibling inert, no scroll lock)
 * - Focus transition into popover upon opening, restored to trigger upon close
 * - Dismissal via Escape key or outside click
 */
export function Popover<T extends HTMLElement = HTMLButtonElement>({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  trigger,
  side = 'bottom',
  align = 'start',
  offset = 8,
  exitDurationMs,
  portalContainer,
  className,
  children,
  ...rest
}: PopoverProps<T>): ReactElement {
  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState<boolean>(defaultOpen);
  const [isRendered, setIsRendered] = useState<boolean>(defaultOpen);
  const [isExiting, setIsExiting] = useState<boolean>(false);

  const isOpen = isControlled ? controlledOpen : internalOpen;

  const triggerId = useId();
  const contentId = useId();

  const triggerRef = useRef<T | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const contextPortalContainer = usePortalContainer();
  const mountTarget = portalContainer ?? contextPortalContainer ?? (typeof document !== 'undefined' ? document.body : null);

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setInternalOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, [setOpen]);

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
  const { x, y, placement } = useAnchoredPosition({
    reference: triggerRef.current,
    contentRef,
    side,
    align,
    offset,
    open: isRendered,
  });

  // Focus management on open: move focus into first focusable or content container
  useEffect(() => {
    if (!isOpen || !isRendered) return;

    const rafId = requestAnimationFrame(() => {
      if (!contentRef.current) return;
      const focusable = contentRef.current.querySelector<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable) {
        focusable.focus();
      } else {
        contentRef.current.focus();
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
      if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) {
        return;
      }
      close();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, close]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  const triggerProps: PopoverTriggerProps<T> = {
    id: triggerId,
    onClick: () => setOpen(!isOpen),
    'aria-haspopup': 'dialog',
    'aria-expanded': isOpen,
    'aria-controls': contentId,
    ref: triggerRef,
  };

  const popoverContent = isRendered && mountTarget ? (
    createPortal(
      <div
        id={contentId}
        ref={contentRef}
        role="dialog"
        tabIndex={-1}
        className={cx(
          'zv-popover',
          `zv-popover--${placement}`,
          isExiting && 'zv-popover--exiting',
          className
        )}
        style={{
          left: `${x}px`,
          top: `${y}px`,
        }}
        onKeyDown={handleKeyDown}
        {...rest}
      >
        {children}
      </div>,
      mountTarget
    )
  ) : null;

  return (
    <>
      {trigger?.(triggerProps)}
      {popoverContent}
    </>
  );
}
