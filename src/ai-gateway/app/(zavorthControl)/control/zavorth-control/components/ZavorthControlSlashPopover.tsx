import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconGitBranch,
  IconTarget,
  IconBolt,
  IconBrain,
  IconStethoscope,
  IconSparkles,
} from '@tabler/icons-react';

export interface SlashCommandItem {
  id: string;
  command: string;
  title: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: string;
  category?: 'session' | 'mission' | 'runtime' | 'system' | string;
  serviceTarget?: string;
  shortcut?: string;
}

export type ZavorthSlashCommand = SlashCommandItem;

export interface ZavorthControlSlashPopoverProps {
  isOpen?: boolean;
  visible?: boolean;
  filterText?: string;
  query?: string;
  onSelectCommand: (command: SlashCommandItem) => void;
  onClose: () => void;
  customCommands?: SlashCommandItem[];
  commands?: SlashCommandItem[];
  selectedIndex?: number;
}

export const DEFAULT_SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'slash-fork',
    command: '/fork',
    title: 'Fork Conversation',
    description: 'Branch conversation at current turn into a new isolated session',
    icon: IconGitBranch,
    badge: 'Session',
    category: 'session',
    serviceTarget: 'ZavorthSessionForkEngine',
    shortcut: 'Alt+F',
  },
  {
    id: 'slash-goal',
    command: '/goal',
    title: 'Mission Goal Plane',
    description: 'Decompose prompt into a structured mission goal with subtasks',
    icon: IconTarget,
    badge: 'GoalPlane',
    category: 'mission',
    serviceTarget: 'GoalPlaneService',
    shortcut: 'Alt+G',
  },
  {
    id: 'slash-skills',
    command: '/skills',
    title: 'Capability Registry',
    description: 'Explore and invoke registered agent capabilities and tools',
    icon: IconBolt,
    badge: 'Capabilities',
    category: 'runtime',
    serviceTarget: 'CapabilityRegistry',
    shortcut: 'Alt+K',
  },
  {
    id: 'slash-model',
    command: '/model',
    title: 'Dynamic Model Catalog',
    description: 'Configure active model provider and reasoning depth level',
    icon: IconBrain,
    badge: 'Models',
    category: 'runtime',
    serviceTarget: 'DynamicModelCatalogService',
    shortcut: 'Alt+M',
  },
  {
    id: 'slash-doctor',
    command: '/doctor',
    title: 'System Diagnostics',
    description: 'Run full readiness matrix and diagnostic health verification',
    icon: IconStethoscope,
    badge: 'Diagnostics',
    category: 'system',
    serviceTarget: 'LiveReadinessService',
    shortcut: 'Alt+D',
  },
  {
    id: 'slash-clean',
    command: '/clean',
    title: 'System Cleanup',
    description: 'Execute system cleanup, clear scratch data, and release memory',
    icon: IconSparkles,
    badge: 'Cleanup',
    category: 'system',
    serviceTarget: 'SystemCleanupService',
    shortcut: 'Alt+C',
  },
];

export function ZavorthControlSlashPopover({
  isOpen,
  visible,
  filterText,
  query,
  onSelectCommand,
  onClose,
  customCommands,
  commands,
  selectedIndex,
}: ZavorthControlSlashPopoverProps) {
  const isPopoverOpen = isOpen ?? visible ?? false;
  const activeQuery = (filterText ?? query ?? '').trim();
  const allCommands = customCommands ?? commands ?? DEFAULT_SLASH_COMMANDS;
  const popoverRef = useRef<HTMLDivElement>(null);

  const filteredCommands = useMemo(() => {
    const rawFilter = activeQuery.startsWith('/') ? activeQuery.slice(1) : activeQuery;
    const normalized = rawFilter.toLowerCase().trim();
    if (!normalized) {
      return allCommands;
    }
    return allCommands.filter((item) => {
      const matchCmd = item.command.toLowerCase().includes(normalized);
      const matchTitle = item.title.toLowerCase().includes(normalized);
      const matchDesc = item.description.toLowerCase().includes(normalized);
      const matchBadge = item.badge ? item.badge.toLowerCase().includes(normalized) : false;
      return matchCmd || matchTitle || matchDesc || matchBadge;
    });
  }, [allCommands, activeQuery]);

  const [highlightedIndex, setHighlightedIndex] = useState<number>(selectedIndex ?? 0);

  useEffect(() => {
    if (selectedIndex !== undefined) {
      setHighlightedIndex(selectedIndex);
    } else {
      setHighlightedIndex(0);
    }
  }, [selectedIndex, filteredCommands]);

  // Clean dismissal on outside click
  useEffect(() => {
    if (!isPopoverOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        popoverRef.current &&
        event.target instanceof Node &&
        !popoverRef.current.contains(event.target)
      ) {
        onClose();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('mousedown', handlePointerDown);
      document.addEventListener('touchstart', handlePointerDown);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('mousedown', handlePointerDown);
        document.removeEventListener('touchstart', handlePointerDown);
      }
    };
  }, [isPopoverOpen, onClose]);

  // Global key navigation listener when popover is open
  useEffect(() => {
    if (!isPopoverOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }

      if (filteredCommands.length === 0) {
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % filteredCommands.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const selected = filteredCommands[highlightedIndex];
        if (selected) {
          onSelectCommand(selected);
        }
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', handleKeyDown, true);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', handleKeyDown, true);
      }
    };
  }, [isPopoverOpen, filteredCommands, highlightedIndex, onSelectCommand, onClose]);

  if (!isPopoverOpen) {
    return null;
  }

  return (
    <div
      ref={popoverRef}
      className="zv-slash-popover compose-skill-popover"
      data-testid="zv-slash-popover"
      role="menu"
      aria-label="Slash commands palette"
    >
      <div className="zv-slash-popover__header">
        <span className="zv-slash-popover__header-icon">/</span>
        <span className="zv-slash-popover__header-title">Commands</span>
        {activeQuery ? (
          <span className="zv-slash-popover__filter-tag">Filter: {activeQuery}</span>
        ) : null}
      </div>

      <div className="zv-slash-popover__list" role="listbox">
        {filteredCommands.length === 0 ? (
          <div className="zv-slash-popover__empty" role="status">
            No matching commands found
          </div>
        ) : (
          filteredCommands.map((item, index) => {
            const isSelected = index === highlightedIndex;
            return (
              <div
                key={item.id}
                className={`zv-slash-popover__item ${isSelected ? 'zv-slash-popover__item--selected' : ''}`}
                role="option"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={() => onSelectCommand(item)}
                onMouseEnter={() => setHighlightedIndex(index)}
              >
                <div className="zv-slash-popover__item-left">
                  {item.icon ? (
                    <span className="zv-slash-popover__item-icon" aria-hidden="true">
                      <item.icon className="zv-slash-popover__item-icon-svg" />
                    </span>
                  ) : null}
                  <div className="zv-slash-popover__item-info">
                    <div className="zv-slash-popover__item-title-row">
                      <strong className="zv-slash-popover__item-cmd">{item.command}</strong>
                      <span className="zv-slash-popover__item-title">{item.title}</span>
                    </div>
                    <p className="zv-slash-popover__item-desc">{item.description}</p>
                  </div>
                </div>

                <div className="zv-slash-popover__item-right">
                  {item.badge ? (
                    <span className="zv-badge zv-badge--slash-target">{item.badge}</span>
                  ) : null}
                  {item.shortcut ? (
                    <kbd className="zv-slash-popover__shortcut">{item.shortcut}</kbd>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="zv-slash-popover__footer">
        <span className="zv-slash-popover__hint">
          <kbd className="zv-kbd">↑</kbd> <kbd className="zv-kbd">↓</kbd> navigate ·{' '}
          <kbd className="zv-kbd">↵</kbd> select · <kbd className="zv-kbd">esc</kbd> dismiss
        </span>
      </div>
    </div>
  );
}
