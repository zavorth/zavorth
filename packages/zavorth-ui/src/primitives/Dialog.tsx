import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  KeyboardEvent as ReactKeyboardEvent,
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

/** Duration of the exit animation in milliseconds (matches --zv-motion-duration-fast: 110ms). */
const EXIT_DURATION_MS = 110;

/** Focusable element selector conforming to WAI-ARIA modal dialog practices. */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DialogContextValue {
  readonly titleId: string;
  readonly descriptionId: string;
  readonly hasTitle: boolean;
  readonly hasDescription: boolean;
  readonly registerTitle: () => () => void;
  readonly registerDescription: () => () => void;
  readonly onClose: () => void;
}

const DialogContext = createContext<DialogContextValue | null>(null);

function useDialogContext(): DialogContextValue | null {
  return useContext(DialogContext);
}

export interface DialogProps {
  /** Whether the dialog is visible and active. */
  readonly open: boolean;
  /** Callback invoked when the user requests dismissal via Escape key or backdrop click. */
  readonly onClose: () => void;
  /**
   * Whether to retain the dialog in the DOM when closed.
   * Defaults to `false` (dialog unmounts completely from the DOM upon closing).
   * When `true`, closed dialog is hidden (`display: none` and `inert`) and focus trap is deactivated.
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
  readonly initialFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Optional accessible name ID for `aria-labelledby`.
   * If omitted and a `<DialogTitle>` is mounted inside, its ID is used automatically.
   * If neither is present, `aria-labelledby` is omitted from the DOM.
   */
  readonly 'aria-labelledby'?: string;
  /**
   * Optional accessible description ID for `aria-describedby`.
   * If omitted and a `<DialogDescription>` is mounted inside, its ID is used automatically.
   * If neither is present, `aria-describedby` is omitted from the DOM.
   */
  readonly 'aria-describedby'?: string;
  /** Custom portal container node. Defaults to `document.body` if available. */
  readonly portalContainer?: HTMLElement | null;
  /** Custom class name applied to the dialog content container. */
  readonly className?: string;
  /** Custom class name applied to the backdrop scrim. */
  readonly backdropClassName?: string;
  readonly children?: ReactNode;
}

/**
 * A modal dialog primitive conforming to WAI-ARIA 1.2 modal dialog requirements.
 *
 * Enforces strict focus trap, pointer-drag guard, accessible labeling,
 * reduced motion compliance, and theme token styling.
 */
export function Dialog({
  open,
  onClose,
  keepMounted = false,
  persistent = false,
  initialFocusRef,
  'aria-labelledby': explicitLabelledBy,
  'aria-describedby': explicitDescribedBy,
  portalContainer,
  className,
  backdropClassName,
  children,
}: DialogProps): ReactElement | null {
  const [isRendered, setIsRendered] = useState<boolean>(open);
  const [isExiting, setIsExiting] = useState<boolean>(false);
  const [hasTitle, setHasTitle] = useState<boolean>(false);
  const [hasDescription, setHasDescription] = useState<boolean>(false);

  const dialogId = useId();
  const defaultTitleId = `zv-dialog-title-${dialogId}`;
  const defaultDescriptionId = `zv-dialog-desc-${dialogId}`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const isPointerDownOnBackdrop = useRef<boolean>(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

    // When transitioning from open to closed:
    if (isRendered && !isExiting) {
      const duration = prefersReducedMotion() ? 0 : EXIT_DURATION_MS;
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
  }, [open, isRendered, isExiting, keepMounted]);

  // Initial focus management & focus restoration
  useEffect(() => {
    if (!open) {
      if (previouslyFocusedElementRef.current && typeof previouslyFocusedElementRef.current.focus === 'function') {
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
        // C3: If no focusable children exist inside dialog, focus the modal container itself
        containerRef.current.focus();
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [open, initialFocusRef]);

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

  const registerTitle = useCallback(() => {
    setHasTitle(true);
    return () => setHasTitle(false);
  }, []);

  const registerDescription = useCallback(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, []);

  // Keyboard navigation & strict Focus Trap
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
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
  const handleBackdropPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) {
      isPointerDownOnBackdrop.current = true;
    } else {
      isPointerDownOnBackdrop.current = false;
    }
  };

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget && isPointerDownOnBackdrop.current) {
      if (!persistent) {
        onClose();
      }
    }
    isPointerDownOnBackdrop.current = false;
  };

  const handleContentPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    isPointerDownOnBackdrop.current = false;
    event.stopPropagation();
  };

  // Resolve accessible labelling attributes
  const resolvedLabelledBy = explicitLabelledBy ?? (hasTitle ? defaultTitleId : undefined);
  const resolvedDescribedBy = explicitDescribedBy ?? (hasDescription ? defaultDescriptionId : undefined);

  if (!isRendered && !keepMounted) {
    return null;
  }

  const isHidden = !open && !isExiting;

  const contextValue: DialogContextValue = {
    titleId: defaultTitleId,
    descriptionId: defaultDescriptionId,
    hasTitle,
    hasDescription,
    registerTitle,
    registerDescription,
    onClose,
  };

  const content = (
    <DialogContext.Provider value={contextValue}>
      <div
        className="zv-dialog-portal"
        hidden={isHidden}
        style={isHidden ? { display: 'none' } : undefined}
      >
        <div
          className={cx(
            'zv-dialog-scrim',
            isExiting && 'zv-dialog-scrim--exiting',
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
            'zv-dialog',
            isExiting && 'zv-dialog--exiting',
            className
          )}
          onKeyDown={handleKeyDown}
          onPointerDown={handleContentPointerDown}
        >
          {children}
        </div>
      </div>
    </DialogContext.Provider>
  );

  const mountTarget = portalContainer ?? (typeof document !== 'undefined' ? document.body : null);
  if (!mountTarget) {
    return isHidden ? null : content;
  }

  return createPortal(content, mountTarget);
}

export interface DialogHeaderProps extends HTMLAttributes<HTMLElement> {
  readonly children?: ReactNode;
}

/** Header container row of a dialog. */
export function DialogHeader({ className, children, ...rest }: DialogHeaderProps): ReactElement {
  return (
    <header className={cx('zv-dialog__header', className)} {...rest}>
      {children}
    </header>
  );
}

export interface DialogTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  readonly children?: ReactNode;
}

/** Accessible title heading of a dialog. Automatically associates with `aria-labelledby`. */
export function DialogTitle({ id, className, children, ...rest }: DialogTitleProps): ReactElement {
  const context = useDialogContext();

  useEffect(() => {
    if (context && !id) {
      return context.registerTitle();
    }
    return undefined;
  }, [context, id]);

  const resolvedId = id ?? context?.titleId;

  return (
    <h2 id={resolvedId} className={cx('zv-dialog__title', className)} {...rest}>
      {children}
    </h2>
  );
}

export interface DialogDescriptionProps extends HTMLAttributes<HTMLParagraphElement> {
  readonly children?: ReactNode;
}

/** Accessible description of a dialog. Automatically associates with `aria-describedby`. */
export function DialogDescription({ id, className, children, ...rest }: DialogDescriptionProps): ReactElement {
  const context = useDialogContext();

  useEffect(() => {
    if (context && !id) {
      return context.registerDescription();
    }
    return undefined;
  }, [context, id]);

  const resolvedId = id ?? context?.descriptionId;

  return (
    <p id={resolvedId} className={cx('zv-dialog__description', className)} {...rest}>
      {children}
    </p>
  );
}

export interface DialogBodyProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

/** Main body region of a dialog with overflow handling. */
export function DialogBody({ className, children, ...rest }: DialogBodyProps): ReactElement {
  return (
    <div className={cx('zv-dialog__body', className)} {...rest}>
      {children}
    </div>
  );
}

export interface DialogFooterProps extends HTMLAttributes<HTMLDivElement> {
  readonly children?: ReactNode;
}

/** Action button footer of a dialog, aligned to the trailing edge. */
export function DialogFooter({ className, children, ...rest }: DialogFooterProps): ReactElement {
  return (
    <footer className={cx('zv-dialog__footer', className)} {...rest}>
      {children}
    </footer>
  );
}

export interface DialogCloseProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly children?: ReactNode;
}

/** Close trigger button for a dialog. */
export function DialogClose({ className, children, onClick, 'aria-label': ariaLabel, ...rest }: DialogCloseProps): ReactElement {
  const context = useDialogContext();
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
      className={cx('zv-dialog__close', className)}
      aria-label={ariaLabel ?? t('action.close')}
      onClick={handleClick}
      {...rest}
    >
      {children ?? <Icon name="chrome.x" size={16} />}
    </button>
  );
}
