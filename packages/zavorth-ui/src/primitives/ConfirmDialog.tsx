import type {
  KeyboardEvent as ReactKeyboardEvent,
  ReactElement,
  ReactNode,
} from 'react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Icon } from '../icons/Icon';
import { useTranslator } from '../i18n';
import { Button } from './Button';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './Dialog';

const DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS = 600;

/**
 * Resolves the confirm dialog done beat duration in milliseconds from
 * `--zv-specific-confirm-dialog-done-beat`. Falls back to 600ms when not present or in SSR.
 */
export function resolveConfirmDialogDoneBeatMs(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS;
  }
  try {
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue('--zv-specific-confirm-dialog-done-beat')
      .trim();
    if (!raw) return DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS;
    if (raw.endsWith('ms')) {
      const parsed = parseFloat(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS;
    }
    if (raw.endsWith('s')) {
      const parsed = parseFloat(raw) * 1000;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS;
    }
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS;
  } catch {
    return DEFAULT_CONFIRM_DIALOG_DONE_BEAT_MS;
  }
}

export interface ConfirmSecondaryAction {
  /** Label for the secondary action button. */
  readonly label: string;
  /** Callback executed when secondary action is clicked. */
  readonly onClick: () => void | Promise<void>;
  /** Whether the secondary action is destructive. Defaults to `false`. */
  readonly destructive?: boolean;
}

export interface ConfirmDialogProps {
  /** Whether the dialog is visible and active. */
  readonly open: boolean;
  /** Callback invoked when dismissal is requested via Cancel, Escape, or backdrop click. */
  readonly onClose: () => void;
  /** Function performing the confirmed operation. Throwing surfaces an inline error. */
  readonly onConfirm?: () => void | Promise<void>;
  /** Optional callback invoked when the user explicitly clicks Cancel. */
  readonly onCancel?: () => void;
  /** Title heading of the confirmation dialog. */
  readonly title: ReactNode;
  /** Descriptive body text explaining the consequence of the action. */
  readonly description?: ReactNode;
  /** Additional body elements rendered below description. */
  readonly children?: ReactNode;
  /** Custom label for the confirm button. Defaults to localized 'Confirm'. */
  readonly confirmLabel?: string;
  /** Custom label for the cancel button. Defaults to localized 'Cancel'. */
  readonly cancelLabel?: string;
  /** Custom label shown while the confirmed operation is pending. Defaults to localized 'Working...'. */
  readonly busyLabel?: string;
  /** Custom label shown when the confirmed operation succeeds. Defaults to localized 'Done'. */
  readonly doneLabel?: string;
  /** Whether this confirmation is for a destructive operation. Defaults to `false`. */
  readonly destructive?: boolean;
  /**
   * If `true`, dismisses immediately when `onConfirm` resolves without holding the 'done' state.
   * Defaults to `false`.
   */
  readonly dismissOnConfirm?: boolean;
  /** A third, non-primary way out shown between Cancel and Confirm. Closes on click. */
  readonly secondaryAction?: ConfirmSecondaryAction;
  /** Optional custom exit transition duration in milliseconds. */
  readonly exitDurationMs?: number;
  /** Custom portal container node. Defaults to document.body. */
  readonly portalContainer?: HTMLElement | null;
}

export type ConfirmDialogStatus = 'idle' | 'pending' | 'done';

/**
 * Presentational confirmation dialog primitive compositing Dialog, Button, and Icon.
 *
 * Implements:
 * - State machine: idle -> pending (aria-busy, loading state) -> done (temporary beat) -> close
 * - Inline accessible error alert with `role="alert"` if `onConfirm` rejects
 * - Strict focus & shortcut ownership:
 *     - `destructive={false}`: initial focus on Confirm button; Enter confirms from non-interactive targets.
 *     - `destructive={true}`: initial focus on Cancel button; global Enter is disabled; Confirm has danger variant.
 * - Localized default strings across all 37 shipped locales.
 * - Rejects `className` to enforce design system consistency.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  onCancel,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel,
  busyLabel,
  doneLabel,
  destructive = false,
  dismissOnConfirm = false,
  secondaryAction,
  exitDurationMs,
  portalContainer,
}: ConfirmDialogProps): ReactElement | null {
  const t = useTranslator();
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [status, setStatus] = useState<ConfirmDialogStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const busy = status === 'pending' || status === 'done';

  const resolvedConfirmLabel = confirmLabel ?? t('action.confirm');
  const resolvedCancelLabel = cancelLabel ?? t('action.cancel');
  const resolvedBusyLabel = busyLabel ?? t('status.working');
  const resolvedDoneLabel = doneLabel ?? t('status.done');

  // Reset state when opening
  useEffect(() => {
    if (open) {
      setStatus('idle');
      setError(null);
    }
  }, [open]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  const run = useCallback(async (): Promise<void> => {
    if (busy) return;
    setError(null);

    if (dismissOnConfirm) {
      try {
        await onConfirm?.();
        onClose();
      } catch (err) {
        setStatus('idle');
        setError(err instanceof Error ? err.message : 'Operation failed');
      }
      return;
    }

    setStatus('pending');
    try {
      await onConfirm?.();
      setStatus('done');
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
      }, resolveConfirmDialogDoneBeatMs());
    } catch (err) {
      setStatus('idle');
      setError(err instanceof Error ? err.message : 'Operation failed');
    }
  }, [busy, dismissOnConfirm, onConfirm, onClose]);

  const handleClose = useCallback((): void => {
    if (!busy) {
      onClose();
    }
  }, [busy, onClose]);

  const handleCancelClick = useCallback((): void => {
    if (!busy) {
      onCancel?.();
      onClose();
    }
  }, [busy, onCancel, onClose]);

  const handleSecondaryClick = useCallback((): void => {
    if (!busy && secondaryAction) {
      void secondaryAction.onClick();
      onClose();
    }
  }, [busy, secondaryAction, onClose]);

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>): void => {
      if (event.key === 'Enter') {
        if (destructive) {
          // Destructive: global Enter shortcut is disabled to prevent accidental data loss.
          return;
        }

        const target = event.target as HTMLElement | null;
        if (target) {
          const tagName = target.tagName.toLowerCase();
          if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') {
            return;
          }
          if (tagName === 'button' && target !== confirmRef.current) {
            return;
          }
        }

        event.preventDefault();
        void run();
      }
    },
    [destructive, run]
  );

  let confirmButtonText = resolvedConfirmLabel;
  if (status === 'pending') {
    confirmButtonText = resolvedBusyLabel;
  } else if (status === 'done') {
    confirmButtonText = resolvedDoneLabel;
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      initialFocusRef={destructive ? cancelRef : confirmRef}
      exitDurationMs={exitDurationMs}
      portalContainer={portalContainer}
      className="zv-confirm-dialog"
    >
      <div onKeyDown={handleKeyDown} className="zv-confirm-dialog__content">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <DialogBody aria-busy={busy || undefined}>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
          {children}

          {error ? (
            <div role="alert" className="zv-confirm-dialog__error">
              <Icon name="chrome.alert-circle" size={16} className="zv-confirm-dialog__error-icon" />
              <span>{error}</span>
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button
            ref={cancelRef}
            variant="ghost"
            disabled={busy}
            onClick={handleCancelClick}
          >
            {resolvedCancelLabel}
          </Button>

          {secondaryAction ? (
            <Button
              variant={secondaryAction.destructive ? 'danger' : 'secondary'}
              disabled={busy}
              onClick={handleSecondaryClick}
            >
              {secondaryAction.label}
            </Button>
          ) : null}

          <Button
            ref={confirmRef}
            variant={destructive ? 'danger' : 'primary'}
            loading={status === 'pending'}
            disabled={busy}
            onClick={() => void run()}
          >
            {confirmButtonText}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}
