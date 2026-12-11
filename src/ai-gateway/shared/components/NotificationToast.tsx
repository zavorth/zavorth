"use client";

/**
 * NotificationToast — UX & Microinteractions
 *
 * Global toast notification component. Renders notifications from the
 * notificationStore as stacked toasts in the top-right corner.
 *
 * Usage: Add <NotificationToast /> to your root layout.
 */

import { useNotificationStore, type Notification } from "@/store/notificationStore";
import { useState } from "react";
import {
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconInfoCircle as IconInfo,
} from "@tabler/icons-react";

const TYPE_CONFIG = {
  success: {
    bg: "bg-success/10",
    border: "border-success/40",
    icon: "text-success",
    iconComponent: IconCheck,
  },
  error: {
    bg: "bg-error/10",
    border: "border-error/40",
    icon: "text-error",
    iconComponent: IconX,
  },
  warning: {
    bg: "bg-warning/10",
    border: "border-warning/40",
    icon: "text-warning",
    iconComponent: IconAlertTriangle,
  },
  info: {
    bg: "bg-info/10",
    border: "border-info/40",
    icon: "text-info",
    iconComponent: IconInfo,
  },
};

function Toast({ notification, onDismiss }: { notification: Notification; onDismiss: (id: number) => void }) {
  const [isExiting, setIsExiting] = useState(false);

  const handleDismiss = () => {
    setIsExiting(true);
    setTimeout(() => onDismiss(notification.id), 200);
  };

  const config = TYPE_CONFIG[notification.type] || TYPE_CONFIG.info;

  return (
    <div
      role="alert"
      aria-live="polite"
      className={`flex items-start gap-3 p-4 rounded-xl border backdrop-blur-xl min-w-[320px] max-w-[420px] animation-toast-in transition-all duration-200 ${
        config.bg
      } ${config.border} ${
        isExiting ? "opacity-0 scale-95" : ""
      }`}
    >
      <div className={config.icon + " w-5 h-5 mt-0.5"}>
        <config.iconComponent />
      </div>
      <div className="flex-1 min-w-0">
        {notification.title && (
          <div className="font-semibold text-text-primary text-sm mb-1">
            {notification.title}
          </div>
        )}
        <div className="text-sm text-text-secondary leading-relaxed">
          {notification.message}
        </div>
      </div>
      {notification.dismissible && (
        <button
          onClick={handleDismiss}
          aria-label="Dismiss notification"
          className="p-1 text-text-secondary hover:text-text-main transition-opacity opacity-60 hover:opacity-100"
        >
          <IconX className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export default function NotificationToast() {
  const { notifications, removeNotification } = useNotificationStore();

  if (notifications.length === 0) return null;

  return (
    <>
      {notifications.map((notification) => (
        <Toast
          key={notification.id}
          notification={notification}
          onDismiss={removeNotification}
        />
      ))}
    </>
  );
}
