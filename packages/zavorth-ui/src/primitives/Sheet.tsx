import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  RefObject,
} from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons/Icon';
import { useTranslator } from '../i18n';
import { prefersReducedMotion } from '../motion';
import { cx } from '../utils/cx';
import { resolveMotionDurationFastMs } from './Dialog';
import { usePortalContainer } from './portal-context';
import { useModalA11y } from './useModalA11y';

export type SheetSide = 'top' | 'right' | 'bottom' | 'left';

interface SheetContextValue {
  readonly titleId: string;
  readonly descriptionId: string;
  readonly hasTitle: boolean;
  readonly hasDescription: boolean;
  readonly registerTitle: () => () => void;
  readonly registerDescription: () => () => void;
  readonly onClose: () => void;
}

const SheetContext = createContext<SheetContextValue | null>(null);

function useSheetContext(): SheetContextValue | null {
  return useContext(SheetContext);
}

export interface SheetProps {
  /** Whether the sheet is visible and active. */
  readonly open: boolean;
  /** Callback invoked when dismissal is requested. */
  readonly onClose: () => void;
  /** Placement side of the viewport the sheet slides in from. Defaults to 'bottom'. */
  readonly side?: SheetSide;
  /** Optional header title text or element. */
  readonly title?: ReactNode;
  /** Optional description text or element. */
  readonly description?: ReactNode;
  /** Optional footer content. */
  readonly footer?: ReactNode;
  /**
   * Whether to retain the sheet in the DOM when closed.
   * Defaults to `false` (sheet unmounts completely from the DOM upon closing).
   * When `true`, closed sheet is hidden (`display: none` and `inert`) and focus trap is deactivated.
   */
  readonly keepMounted?: boolean;
  /**
   * If `true`, prevents dismissal via Escape key or backdrop click.
   * Defaults to `false`.
   */
  readonly persistent?: boolean;
  /**
   * Explicit element ref to receive initial focus upon opening.
   * If omitted, focus lands on the first focusable child; if none exists,
   * focus lands directly on the modal container (`tabIndex={-1}`).
   */
  readonly initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  /**
   * Optional custom duration of the exit transition in milliseconds.
   * If omitted, dynamically resolved from `--zv-motion-duration-fast` (110ms default).
   */
  readonly exitDurationMs?: number;
  /** Optional accessible name ID for `aria-labelledby`. */
  readonly 'aria-labelledby'?: string;
  /** Optional accessible description ID for `aria-describedby`. */
  readonly 'aria-describedby'?: string;
  /** Custom portal container node. Defaults to `document.body` if available. */
  readonly portalContainer?: HTMLElement | null;
  /** Custom class name applied to the sheet content container. */
  readonly className?: string;
  /** Custom class name applied to the backdrop scrim. */
  readonly backdropClassName?: string;
  readonly children?: ReactNode;
}

/**
 * A slide-over panel primitive conforming to WAI-ARIA modal dialog requirements.
 *
 * Anchored to a viewport edge (`bottom`, `top`, `left`, `right`). Enforces strict
 * focus trap, pointer-drag guard, accessible labeling, reduced motion compliance,
 * and theme token styling.
 */
export function Sheet({
  open,
  onClose,
  side = 'bottom',
  title,
  description,
  footer,
  keepMounted = false,
  persistent = false,
  initialFocusRef,
  exitDurationMs,
  'aria-labelledby': explicitLabelledBy,
  'aria-describedby': explicitDescribedBy,
  portalContainer,
  className,
  backdropClassName,
  children,
}: SheetProps): ReactElement | null {
  const [isRendered, setIsRendered] = useState<boolean>(open);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const swipeStartRef = useRef<{ readonly x: number; readonly y: number; readonly t: number } | null>(null);
  const [hasTitle, setHasTitle] = useState<boolean>(Boolean(title));
  const [hasDescription, setHasDescription] = useState<boolean>(Boolean(description));

  const sheetId = useId();
  const defaultTitleId = `zv-sheet-title-${sheetId}`;
  const defaultDescriptionId = `zv-sheet-desc-${sheetId}`;

  const portalRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const contextPortalContainer = usePortalContainer();
  const effectivePortalContainer = portalContainer ?? contextPortalContainer;

  const {
    handleKeyDown,
    handleContentPointerDown,
    handleBackdropPointerDown,
    handleBackdropClick,
  } = useModalA11y({
    open,
    containerRef,
    portalRef,
    initialFocusRef,
    persistent,
    onClose,
    portalContainer: effectivePortalContainer,
  });

  // Manage mount / unmount lifecycle and exit transitions
  useEffect(() => {
    if (open) {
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
        if (!keepMounted) {
          setIsRendered(false);
        }
      } else {
        setIsExiting(true);
        exitTimerRef.current = setTimeout(() => {
          setIsExiting(false);
          if (!keepMounted) {
            setIsRendered(false);
          }
          exitTimerRef.current = null;
        }, duration);
      }
    }

    return () => {
      if (exitTimerRef.current !== null) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [open, isRendered, isExiting, keepMounted, exitDurationMs]);

  const registerTitle = useCallback(() => {
    setHasTitle(true);
    return () => setHasTitle(false);
  }, []);

  const registerDescription = useCallback(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, []);

  // Resolve accessible labelling attributes
  const isLabelled = Boolean(explicitLabelledBy || title || hasTitle);
  const isDescribed = Boolean(explicitDescribedBy || description || hasDescription);

  const resolvedLabelledBy = explicitLabelledBy ?? (isLabelled ? defaultTitleId : undefined);
  const resolvedDescribedBy = explicitDescribedBy ?? (isDescribed ? defaultDescriptionId : undefined);

  if (!isRendered && !keepMounted) {
    return null;
  }

  const isHidden = !open && !isExiting;

  const contextValue: SheetContextValue = {
    titleId: defaultTitleId,
    descriptionId: defaultDescriptionId,
    hasTitle: isLabelled,
    hasDescription: isDescribed,
    registerTitle,
    registerDescription,
    onClose,
  };

  const handleSheetPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    handleContentPointerDown(e);
    if (persistent) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };

  const handleSheetPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || persistent) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(1, Date.now() - start.t);

    const primaryDelta =
      side === 'bottom'
        ? dy
        : side === 'top'
          ? -dy
          : side === 'right'
            ? dx
            : -dx;
    const crossDelta = side === 'bottom' || side === 'top' ? Math.abs(dx) : Math.abs(dy);
    if (primaryDelta <= 0 || crossDelta > primaryDelta) return;

    const velocityPxPerMs = primaryDelta / dt;
    if (primaryDelta >= 88 || (primaryDelta >= 32 && velocityPxPerMs >= 0.45)) {
      onClose();
    }
  };

  const content = (
    <SheetContext.Provider value={contextValue}>
      <div
        ref={portalRef}
        className="zv-sheet-portal"
        hidden={isHidden}
        style={isHidden ? { display: 'none' } : undefined}
      >
        <div
          className={cx(
            'zv-sheet-scrim',
            isExiting && 'zv-sheet-scrim--exiting',
            backdropClassName
          )}
          onPointerDown={handleBackdropPointerDown}
          onClick={handleBackdropClick}
          aria-hidden="true"
        />
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={resolvedLabelledBy}
          aria-describedby={resolvedDescribedBy}
          tabIndex={-1}
          className={cx(
            'zv-sheet',
            `zv-sheet--${side}`,
            isExiting && 'zv-sheet--exiting',
            className
          )}
          onKeyDown={handleKeyDown}
          onPointerDown={handleSheetPointerDown}
          onPointerUp={handleSheetPointerUp}
        >
          {(title || description) && (
            <SheetHeader>
              {title && <SheetTitle id={defaultTitleId}>{title}</SheetTitle>}
              {description && <SheetDescription id={defaultDescriptionId}>{description}</SheetDescription>}
              <SheetClose />
            </SheetHeader>
          )}
          {children}
          {footer && <SheetFooter>{footer}</SheetFooter>}
        </div>
      </div>
    </SheetContext.Provider>
  );

  const mountTarget = effectivePortalContainer ?? (typeof document !== 'undefined' ? document.body : null);
  if (!mountTarget) {
    return isHidden ? null : content;
  }

  return createPortal(content, mountTarget);
}

export interface SheetHeaderProps extends HTMLAttributes<HTMLElement> {
  readonly children?: ReactNode;
}

/** Header container row of a sheet. */
export function SheetHeader({ className, children, ...rest }: SheetHeaderProps): ReactElement {
  return (
    <header className={cx('zv-sheet__header', className)} {...rest}>
      {children}
    </header>
  );
}

export interface SheetTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  readonly children?: ReactNode;
}

/** Accessible title heading of a sheet. Automatically associates with `aria-labelledby`. */
export function SheetTitle({ id, className, children, ...rest }: SheetTitleProps): ReactElement {
  const context = useSheetContext();

  useEffect(() => {
    if (context && !id) {
      return context.registerTitle();
    }
    return undefined;
  }, [context, id]);

  const resolvedId = id ?? context?.titleId;

  return (
    <h2 id={resolvedId} className={cx('zv-sheet__title', className)} {...rest}>
      {children}
    </h2>
  );
}

export interface SheetDescriptionProps extends HTMLAttributes<HTMLParagraphElement> {
  readonly children?: ReactNode;
}

/** Accessible description of a sheet. Automatically associates with `aria-describedby`. */
export function SheetDescription({ id, className, children, ...rest }: SheetDescriptionProps): ReactElement {
  const context = useSheetContext();

  useEffect(() => {
    if (context && !id) {
      return context.registerDescription();
    }
    return undefined;
  }, [context, id]);

  const resolvedId = id ?? context?.descriptionId;

  return (
    <p id={resolvedId} className={cx('zv-sheet__description', className)} {...rest}>
      {children}
    </p>
  );
}

export interface SheetBodyProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

/** Main body region of a sheet with overflow handling. */
export function SheetBody({ className, children, ...rest }: SheetBodyProps): ReactElement {
  return (
    <div className={cx('zv-sheet__body', className)} {...rest}>
      {children}
    </div>
  );
}

export interface SheetFooterProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

/** Action button footer of a sheet, aligned to the trailing edge. */
export function SheetFooter({ className, children, ...rest }: SheetFooterProps): ReactElement {
  return (
    <footer className={cx('zv-sheet__footer', className)} {...rest}>
      {children}
    </footer>
  );
}

export interface SheetCloseProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly children?: ReactNode;
}

/** Close trigger button for a sheet. */
export function SheetClose({ className, children, onClick, 'aria-label': ariaLabel, ...rest }: SheetCloseProps): ReactElement {
  const context = useSheetContext();
  const t = useTranslator();

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>): void => {
    onClick?.(event);
    if (!event.defaultPrevented) {
      context?.onClose();
    }
  };

  return (
    <button
      type="button"
      className={cx('zv-sheet__close', className)}
      aria-label={ariaLabel ?? t('action.close')}
      onClick={handleClick}
      {...rest}
    >
      {children ?? <Icon name="chrome.x" size={16} />}
    </button>
  );
}
