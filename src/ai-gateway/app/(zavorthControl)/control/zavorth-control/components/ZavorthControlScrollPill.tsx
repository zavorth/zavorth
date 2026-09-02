import React from 'react';

export interface ZavorthControlScrollPillProps {
  visible?: boolean;
  show?: boolean;
  unreadCount?: number;
  onClick: () => void;
  label?: string;
}

export function ZavorthControlScrollPill({
  visible,
  show,
  unreadCount = 0,
  onClick,
  label,
}: ZavorthControlScrollPillProps) {
  const isVisible = Boolean(visible ?? show ?? false);

  if (!isVisible) {
    return null;
  }

  const defaultLabel = unreadCount > 0 ? 'New messages' : 'Jump to latest';
  const displayLabel = label || defaultLabel;

  return (
    <div
      className="zv-scroll-pill-container bcc-scroll-pill-container"
      data-testid="zv-scroll-pill-container"
    >
      <button
        type="button"
        className="zv-scroll-pill bcc-scroll-pill"
        data-testid="zv-scroll-pill"
        onClick={onClick}
        aria-label={
          unreadCount > 0
            ? `${unreadCount} unread message${unreadCount > 1 ? 's' : ''}. Jump to latest.`
            : 'Jump to latest message'
        }
      >
        <span className="zv-scroll-pill__icon" aria-hidden="true">
          ↓
        </span>
        <span className="zv-scroll-pill__label">{displayLabel}</span>
        {unreadCount > 0 ? (
          <span className="zv-scroll-pill__badge" data-testid="zv-scroll-pill-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>
    </div>
  );
}
