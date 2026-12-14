/**
 * Retention registry for native notifications.
 *
 * Windows emits `close` on banner timeout even while Action Center keeps
 * the notification clickable, so `close` must NOT release the retained
 * object — only consumption (`click`/`action`) or failed delivery does.
 * A TTL bounds retention so the OS never shows a notification whose
 * handler is gone.
 */

/** Structural minimum: Electron's Notification and Node's EventEmitter both
 *  fit. Method syntax (not property arrows) keeps the check bivariant
 *  against Electron's overloaded `on` signatures. */
export interface RetainedNotification {
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  removeListener(event: string, listener: (...args: unknown[]) => void): unknown;
  close(): void;
}

const RELEASE_EVENTS = ['click', 'action', 'failed'] as const;

export const NOTIFICATION_RETENTION_TTL_MS = 10 * 60 * 1000;

export interface NotificationRegistry {
  retain: (notification: RetainedNotification) => void;
  has: (notification: RetainedNotification) => boolean;
  /** Close and release every retained notification (bridge shutdown). */
  closeAll: () => void;
  readonly size: number;
}

export function createNotificationRegistry(
  options: { readonly ttlMs?: number } = {},
): NotificationRegistry {
  const ttlMs = options.ttlMs ?? NOTIFICATION_RETENTION_TTL_MS;
  const live = new Set<RetainedNotification>();
  const timers = new Map<RetainedNotification, ReturnType<typeof setTimeout>>();

  function release(notification: RetainedNotification): void {
    const timer = timers.get(notification);
    if (timer) {
      clearTimeout(timer);
      timers.delete(notification);
    }
    live.delete(notification);

    const onRelease = releases.get(notification);
    if (onRelease) {
      releases.delete(notification);
      for (const event of RELEASE_EVENTS) {
        notification.removeListener(event, onRelease);
      }
    }
  }

  const releases = new Map<RetainedNotification, () => void>();

  return {
    retain(notification: RetainedNotification): void {
      live.add(notification);

      const onRelease = (): void => release(notification);
      releases.set(notification, onRelease);

      for (const event of RELEASE_EVENTS) {
        notification.on(event, onRelease);
      }

      const timer = setTimeout(() => {
        notification.close();
        release(notification);
      }, ttlMs);
      timers.set(notification, timer);
      timer.unref?.();
    },
    has: (notification) => live.has(notification),
    closeAll(): void {
      for (const notification of [...live]) {
        try {
          notification.close();
        } finally {
          release(notification);
        }
      }
    },
    get size(): number {
      return live.size;
    },
  };
}
