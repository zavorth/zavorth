import React, { useState } from 'react';
import { IconBulb, IconX } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export const DISMISSED_TIPS_STORAGE_KEY = 'zavorth:dismissed-tips';

export function getDismissedTipIds(): readonly string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_TIPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function isTipDismissed(tipId: string): boolean {
  return getDismissedTipIds().includes(tipId);
}

export function dismissTip(tipId: string): void {
  if (typeof window === 'undefined' || !tipId) return;
  const current = new Set(getDismissedTipIds());
  current.add(tipId);
  try {
    window.localStorage.setItem(DISMISSED_TIPS_STORAGE_KEY, JSON.stringify([...current]));
  } catch (error) { rendererLogger.debug('Ignore storage quota errors', error); }
}

export function resetDismissedTips(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DISMISSED_TIPS_STORAGE_KEY);
  } catch (error) { rendererLogger.debug('Ignore storage errors', error); }
}

export interface TipBubbleProps {
  readonly id: string;
  readonly message: string;
  readonly className?: string;
}

/**
 * Non-intrusive contextual tip bubble that remembers dismissal per tip ID.
 */
export const TipBubble: React.FC<TipBubbleProps> = ({ id, message, className = '' }) => {
  const t = useTranslator();
  const [dismissed, setDismissed] = useState<boolean>(() => isTipDismissed(id));

  if (dismissed) return null;

  return (
    <div
      role="note"
      data-testid={`tip-bubble-${id}`}
      className={`flex items-center justify-between gap-2.5 rounded-xl border border-zv-line bg-zv-raised/90 px-3 py-2 text-[12px] text-zv-secondary shadow-zv-sm ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <IconBulb size={14} stroke={1.7} className="text-zv-accent shrink-0" />
        <span className="leading-snug">{message}</span>
      </div>
      <button
        type="button"
        data-testid={`tip-bubble-dismiss-${id}`}
        onClick={() => {
          dismissTip(id);
          setDismissed(true);
        }}
        aria-label={t('action.close')}
        title={t('action.close')}
        className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer shrink-0"
      >
        <IconX size={13} stroke={1.7} />
      </button>
    </div>
  );
};
