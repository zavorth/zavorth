"use client";

/**
 * NotificationToast — UX & Microinteractions
 *
 * Global toast notification component. Renders notifications from the
 * notificationStore as stacked toasts in the top-right corner.
 *
 * Usage: Add <NotificationToast /> to your root layout.
 */

import { useNotificationStore } from "@/store/notificationStore";
import { useState } from "react";
import {
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconInfoCircle as IconInfo,
} from "@tabler/icons-react";

const TYPE_CONFIG = {
  success: {
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/40",
    icon: "text-emerald-500",
    iconComponent: IconCheck,
  },
  error: {
    bg: "bg-rose-500/10",
    border: "border-rose-500/40",
    icon: "text-rose-500",
    iconComponent: IconX,
  },
  warning: {
    bg: "bg-amber-500/10",
    border: "border-amber-500/40",
    icon: "text-amber-500",
    iconComponent: IconAlertTriangle,
  },
  info: {
    bg: "bg-blue-500/10",
    border: "border-blue-500/40",
    icon: "text-blue-500",
    iconComponent: IconInfo,
  },
};

function Toast({ notification, onDismiss }: { notification: any; onDismiss: (id: string) => void }) {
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
