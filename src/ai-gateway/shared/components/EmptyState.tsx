"use client";

/**
 * EmptyState — UX
 *
 * Reusable empty state component for zavorthControl sections when no data
 * is available. Provides visual feedback and optional action button.
 *
 * Usage:
 *   <EmptyState
 *     icon={IconFileOff}
 *     title="No providers yet"
 *     description="Add your first API provider to get started."
 *     actionLabel="Add Provider"
 *     onAction={() => router.push('/providers/add')}
 *   />
 */

import React from 'react';
import { IconFileOff } from '@tabler/icons-react';

interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }>;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: (() => void) | null;
}

export default function EmptyState({
  icon: Icon = IconFileOff,
  title = "Nothing here yet",
  description = "",
  actionLabel = "",
  onAction = null,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center min-h-[200px]">
      <div className="w-12 h-12 mb-4 opacity-60">
        <Icon className="w-full h-full" />
      </div>
      <h3 className="text-lg font-semibold text-text-primary mb-2">
        {title}
      </h3>
      {description && (
        <p className="text-sm text-text-secondary max-w-[320px] leading-relaxed mt-2">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-5 px-6 py-2.5 rounded-lg border border-accent/40 bg-accent/15 text-accent text-sm font-medium cursor-pointer transition-all duration-200 hover:bg-accent/25 hover:-translate-y-0.5 focus:outline-2 focus:outline-offset-2 focus:outline-accent"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
