import React, { useEffect, useState, type ComponentType } from 'react';
import { AlertTriangle, Check, Info, X } from '@/shared/lib/icons';

export type ToastType = 'info' | 'success' | 'warning' | 'error';
export type ZavorthToastTone = ToastType | 'action';

export interface ToastAction {
  label: string;
  onClick?: () => void;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  message?: string;
  type?: ToastType;
  tone?: ZavorthToastTone;
  timestamp?: number;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
  action?: ToastAction;
}

export type ZavorthToastMessage = ToastMessage;

export interface ZavorthControlToastContainerProps {
  toasts?: ToastMessage[];
  onDismiss: (id: string) => void;
  position?: 'bottom-right' | 'top-right' | 'bottom-center' | 'top-left' | 'bottom-left';
}

function resolveToastTone(toast: ToastMessage): ToastType {
  const tone = toast.tone ?? toast.type ?? 'info';
  if (tone === 'action') return 'info';
  return tone;
}

/** The tone's mark from the icon library - never a raw glyph character
 *  (the front's no-emoji doctrine). */
function resolveToastIcon(tone: ToastType): ComponentType<{ className?: string; size?: number | string; strokeWidth?: number | string }> {
  switch (tone) {
    case 'success':
      return Check;
    case 'warning':
      return AlertTriangle;
    case 'error':
      return X;
    case 'info':
    default:
      return Info;
  }
}

interface ToastItemProps {
  toast: ToastMessage;
  onDismiss: (id: string) => void;
}

function ZavorthControlToastItem({ toast, onDismiss }: ToastItemProps) {
  const tone = resolveToastTone(toast);
  const ToastIcon = resolveToastIcon(tone);
  const description = toast.description || toast.message;
  const durationMs = toast.durationMs ?? 5000;
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (durationMs <= 0 || isPaused || typeof window === 'undefined') {
      return;
    }

    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [toast.id, durationMs, isPaused, onDismiss]);

  const handleAction = () => {
    if (toast.onAction) {
      toast.onAction();
    } else if (toast.action?.onClick) {
      toast.action.onClick();
    }
  };

  const actionLabel = toast.actionLabel || toast.action?.label;

  return (
    <article
      className={`zv-toast zv-toast--${tone} bcc-toast`}
      data-testid={`zv-toast-${toast.id}`}
      data-tone={tone}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="zv-toast__header">
        <span className={`zv-toast__icon zv-toast__icon--${tone}`} aria-hidden="true">
          <ToastIcon size={14} strokeWidth={2.25} />
        </span>
        <strong className="zv-toast__title">{toast.title}</strong>
        <button
          type="button"
          className="zv-toast__dismiss-btn"
          onClick={() => onDismiss(toast.id)}
          aria-label={`Dismiss notification: ${toast.title}`}
        >
          <X size={13} />
        </button>
      </div>

      {description ? (
        <p className="zv-toast__description">{description}</p>
      ) : null}

      {actionLabel ? (
        <div className="zv-toast__actions">
          <button
            type="button"
            className="zv-btn zv-btn--xs zv-btn--secondary zv-toast__action-btn"
            onClick={handleAction}
          >
            {actionLabel}
          </button>
        </div>
      ) : null}

      {durationMs > 0 ? (
        <div className="zv-toast__progress-track" aria-hidden="true">
          <div
            className={`zv-toast__progress-bar zv-toast__progress-bar--${tone} ${
              isPaused ? 'zv-toast__progress-bar--paused' : ''
            }`}
            style={{
              animationDuration: `${durationMs}ms`,
            }}
          />
        </div>
      ) : null}
    </article>
  );
}

export function ZavorthControlToastContainer({
  toasts = [],
  onDismiss,
  position = 'bottom-right',
}: ZavorthControlToastContainerProps) {
  if (!toasts || toasts.length === 0) {
    return null;
  }

  return (
    <aside
      className={`zv-toast-container zv-toast-container--${position} bcc-toast-container`}
      data-testid="zv-toast-container"
      role="region"
      aria-label="System notifications"
    >
      <div className="zv-toast-stack" role="list">
        {toasts.map((toast) => (
          <ZavorthControlToastItem
            key={toast.id}
            toast={toast}
            onDismiss={onDismiss}
          />
        ))}
      </div>
    </aside>
  );
}
