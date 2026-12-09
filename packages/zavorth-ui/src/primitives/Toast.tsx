import { Toaster, type ToasterProps, type ToastT, type ToastClassnames, type ExternalToast, type Action, toast as sonnerToast } from 'sonner';
import { useTranslator } from '../i18n';
import { cx } from '../utils/cx';
import type { ReactElement } from 'react';

/** Notification severity. */
export type ToastKind = 'success' | 'error' | 'warning' | 'info' | 'loading';

/** User-facing action attached to a toast. */
export interface ToastAction {
  /** Button label. */
  label: string;
  /** Called when the user clicks the action. */
  onClick: () => void;
}

/** Options for creating a toast. */
export interface ToastOptions {
  /** Unique id for programmatic dismissal. */
  id?: string | number;
  /** Secondary detail line. */
  description?: string;
  /** Action button. */
  action?: ToastAction;
  /** Duration in milliseconds. 0 = persistent. */
  duration?: number;
  /** Toast severity. Defaults to 'info'. */
  kind?: ToastKind;
  /** Icon name from Zavorth registry (e.g. 'chrome.check'). */
  icon?: string;
}

/** Promise toast options. */
export interface PromiseToastOptions<T> {
  /** Toast shown while promise is pending. */
  loading?: string | ToastOptions;
  /** Toast shown on success. */
  success?: string | ToastOptions;
  /** Toast shown on error. */
  error?: string | ToastOptions;
  /** Called when the toast is dismissed (any outcome). */
  onDismiss?: () => void;
}

/** Public toast API — stable surface for callers. */
export interface ToastApi {
  /** Show a success toast. */
  success(message: string, options?: ToastOptions): string | number;
  /** Show an error toast. */
  error(message: string, options?: ToastOptions): string | number;
  /** Show a warning toast. */
  warning(message: string, options?: ToastOptions): string | number;
  /** Show an info toast. */
  info(message: string, options?: ToastOptions): string | number;
  /** Show a loading toast (persistent until dismissed). */
  loading(message: string, options?: ToastOptions): string | number;
  /** Show a promise-based toast (loading → success/error). */
  promise<T>(promise: Promise<T>, options: PromiseToastOptions<T>): Promise<T>;
  /** Dismiss a specific toast by id. */
  dismiss(id?: string | number): void;
  /** Dismiss all toasts. */
  dismissAll(): void;
}

/** Internal Sonner toast options mapped from our API. */
function toSonnerOptions(
  t: ReturnType<typeof useTranslator>,
  kind: ToastKind,
  options?: ToastOptions
): ExternalToast {
  const duration = options?.duration ?? (kind === 'error' || kind === 'warning' ? 0 : 4000);

  const classNames: ToastClassnames = {
    toast: cx('zv-toast', `zv-toast--${kind}`),
    description: 'zv-toast__description',
    actionButton: 'zv-toast__action',
    closeButton: 'zv-toast__close',
  };

  const toastOptions: ExternalToast = {
    description: options?.description,
    duration,
    classNames,
    action: options?.action
      ? {
          label: options.action.label,
          onClick: options.action.onClick,
        }
      : undefined,
    closeButton: true,
  };
  if (options?.id !== undefined) {
    toastOptions.id = options.id;
  }
  return toastOptions;
}

/**
 * Toast primitive — provider-agnostic wrapper around Sonner.
 *
 * Exposes the same API as the legacy `notifications.ts` store so call sites
 * can migrate 1:1. All user-facing strings go through the Zavorth i18n system.
 *
 * Usage:
 *   import { toast } from '@zavorth/ui';
 *   toast.success('Bot saved');
 *   toast.promise(saveBot(bot), { loading: 'Saving...', success: 'Saved!' });
 */
export function ToastProvider({
  position = 'top-right',
  expand = true,
  visibleToasts = 4,
  ...props
}: Omit<ToasterProps, 'children'>): ReactElement {
  return (
    <Toaster
      position={position}
      expand={expand}
      visibleToasts={visibleToasts}
      toastOptions={{ classNames: { toast: 'zv-toaster' } }}
      {...props}
    />
  );
}

/** Hook to access the toast API from any component inside an I18nProvider. */
export function useToast(): ToastApi {
  const t = useTranslator();

  const api: ToastApi = {
    success: (message, options) =>
      sonnerToast.success(message, toSonnerOptions(t, 'success', options)),
    error: (message, options) =>
      sonnerToast.error(message, toSonnerOptions(t, 'error', options)),
    warning: (message, options) =>
      sonnerToast.warning(message, toSonnerOptions(t, 'warning', options)),
    info: (message, options) =>
      sonnerToast.info(message, toSonnerOptions(t, 'info', options)),
    loading: (message, options) =>
      sonnerToast.loading(message, toSonnerOptions(t, 'loading', options)),
    promise: <T,>(promise: Promise<T>, options: PromiseToastOptions<T>) => {
      const loadingMsg = typeof options.loading === 'string' ? options.loading : options.loading ? t('toast.region') : undefined;
      const successMsg = typeof options.success === 'string' ? options.success : options.success ? t('action.done') : undefined;
      const errorMsg = typeof options.error === 'string' ? options.error : options.error ? t('common.error') : undefined;

      type PromiseData = Parameters<typeof sonnerToast.promise>[1];
      const promiseData: PromiseData = {
        loading: loadingMsg,
        success: successMsg,
        error: errorMsg,
      };
      if (options.onDismiss) {
        promiseData.finally = options.onDismiss;
      }
      sonnerToast.promise(promise, promiseData);

      return promise;
    },
    dismiss: (id) => sonnerToast.dismiss(id),
    dismissAll: () => sonnerToast.dismiss(),
  };

  return api;
}

/** Re-export Sonner's Toaster for advanced use (e.g. custom renderers). */
export { Toaster } from 'sonner';
export type { ToastT, ToastClassnames, ExternalToast, Action };