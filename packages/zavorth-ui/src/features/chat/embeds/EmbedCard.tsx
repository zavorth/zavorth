import React from 'react';
import { Icon, type IconName } from '../../../icons';

export interface EmbedCardProps {
  readonly testId: string;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly iconName?: IconName | undefined;
  readonly headerRight?: React.ReactNode;
  readonly children: React.ReactNode;
}

/**
 * Shared card chrome for rich embeds. Prism widgets (tool-driven surfaces)
 * carry their own card in the desktop host; embeds are text-native, so this
 * frame gives them the same visual language (icon chip, title block, border
 * and radius tokens) without coupling the shared UI package to the desktop
 * widget store.
 */
export const EmbedCard: React.FC<EmbedCardProps> = ({
  testId,
  title,
  subtitle,
  iconName,
  headerRight,
  children,
}) => (
  <div
    data-testid={testId}
    className="my-3 overflow-hidden rounded-xl border border-zv-line/55 bg-zv-raised/35"
  >
    {(title || headerRight) && (
      <div className="flex items-center justify-between gap-2 border-b border-zv-line/40 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {iconName && (
            <span className="grid size-5 shrink-0 place-items-center rounded bg-zv-overlay border border-zv-line/50">
              <Icon name={iconName} size={12} className="text-zv-muted" />
            </span>
          )}
          <div className="min-w-0">
            {title && <div className="truncate text-[12.5px] font-medium text-zv-primary">{title}</div>}
            {subtitle && <div className="truncate text-[11px] text-zv-muted">{subtitle}</div>}
          </div>
        </div>
        {headerRight}
      </div>
    )}
    {children}
  </div>
);
