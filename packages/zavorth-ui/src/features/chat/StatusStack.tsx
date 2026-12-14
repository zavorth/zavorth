import React, { useState } from 'react';
import {
  computeNestingIndentRem,
  defaultCollapsedForKind,
  orderStatusStackGroups,
  type StatusGroupKind,
  type StatusStackGroup,
  type StatusStackItem,
} from '@zavorth/core';
import { Icon } from '../../icons';

const STATUS_GLYPH: Readonly<Record<NonNullable<StatusStackItem['status']>, string>> = {
  pending: '○',
  running: '•',
  done: '✓',
  error: '!',
  cancelled: '–',
};

export interface StatusStackProps {
  readonly groups: readonly StatusStackGroup[];
  readonly onDismissItem?: (kind: StatusGroupKind, itemId: string) => void;
}

export const StatusStack: React.FC<StatusStackProps> = ({ groups, onDismissItem }) => {
  const ordered = orderStatusStackGroups(groups);
  const [collapsedState, setCollapsedState] = useState<Partial<Record<StatusGroupKind, boolean>>>({});

  if (ordered.length === 0) {
    return null;
  }

  const isCollapsed = (kind: StatusGroupKind, initial?: boolean): boolean => {
    const override = collapsedState[kind];
    if (override !== undefined) return override;
    return initial ?? defaultCollapsedForKind(kind);
  };

  const toggleGroup = (kind: StatusGroupKind, current: boolean): void => {
    setCollapsedState((prev) => ({ ...prev, [kind]: !current }));
  };

  return (
    <div
      data-testid="composer-status-stack"
      className="flex flex-col border border-[var(--zv-alias-border-subtle)] rounded-md bg-[var(--zv-alias-surface-raised)] max-h-56 overflow-y-auto"
      style={{ overscrollBehaviorY: 'contain' }}
    >
      {ordered.map((group) => {
        const collapsed = isCollapsed(group.kind, group.collapsed);
        const isError = group.kind === 'error';

        return (
          <section
            key={group.kind}
            data-testid={`status-stack-group-${group.kind}`}
            data-collapsed={String(collapsed)}
            className={
              isError
                ? 'border-b border-[var(--zv-alias-danger-solid)]/30 bg-[var(--zv-alias-danger-soft)] mt-0 pt-0'
                : 'border-b last:border-b-0 border-[var(--zv-alias-border-subtle)]'
            }
          >
            <button
              type="button"
              data-testid={`status-stack-toggle-${group.kind}`}
              onClick={() => toggleGroup(group.kind, collapsed)}
              className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]"
              aria-expanded={!collapsed}
            >
              <span className="flex items-center gap-1.5">
                <Icon
                  name={collapsed ? 'chrome.chevron-right' : 'chrome.chevron-down'}
                  size={12}
                />
                <span>{group.title}</span>
              </span>
              <span className="font-mono text-[10px] text-[var(--zv-alias-text-muted)]">
                {group.summary ?? group.items.length}
              </span>
            </button>

            {!collapsed && (
              <ul
                data-testid={`status-stack-list-${group.kind}`}
                className="max-h-32 overflow-y-auto px-2 pb-1.5 flex flex-col gap-0.5"
                style={{ overscrollBehaviorY: 'auto' }}
              >
                {group.items.map((item) => {
                  const indentRem = computeNestingIndentRem(item.depth ?? 0);
                  return (
                    <li
                      key={item.id}
                      data-testid={`status-stack-item-${item.id}`}
                      data-depth={item.depth ?? 0}
                      className="flex items-center justify-between gap-2 py-0.5 text-[11px] text-[var(--zv-alias-text-secondary)]"
                      style={{ paddingLeft: `${indentRem}rem` }}
                    >
                      {item.href ? (
                        <a
                          href={item.href}
                          className="truncate underline text-[var(--zv-alias-accent-solid)]"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <span className="flex min-w-0 items-center gap-1">
                          {item.status && (
                            <span
                              aria-hidden="true"
                              data-status={item.status}
                              className="shrink-0 font-mono text-[10px] text-[var(--zv-alias-text-muted)]"
                            >
                              {STATUS_GLYPH[item.status]}
                            </span>
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>
                      )}
                      {onDismissItem && (
                        <button
                          type="button"
                          onClick={() => onDismissItem(group.kind, item.id)}
                          className="p-0.5 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]"
                          aria-label={item.label}
                        >
                          <Icon name="chrome.x" size={11} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
};
