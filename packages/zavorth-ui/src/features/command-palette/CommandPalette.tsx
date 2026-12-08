import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  ACTION_CATEGORIES,
  comboFromEvent,
  defaultActionRegistry,
  type ActionCategory,
  type RegisteredAction,
} from '@zavorth/core';
import { Icon } from '../../icons/Icon';
import { useTranslator } from '../../i18n';
import type { TranslationKey } from '../../i18n/catalog';
import { TipKeybindLabel } from '../../primitives/TipKeybindLabel';
import { Kbd } from '../../primitives/Kbd';

export interface CommandPaletteProps {
  readonly isOpen?: boolean | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
}

export function CommandPalette({
  isOpen: controlledOpen,
  onOpenChange,
}: CommandPaletteProps): ReactElement | null {
  const t = useTranslator();
  const [internalOpen, setInternalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const setOpen = (open: boolean): void => {
    if (!isControlled) {
      setInternalOpen(open);
    }
    onOpenChange?.(open);
  };

  // Global mod+k / cmd+k toggle
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent): void => {
      const combo = comboFromEvent(e);
      if (combo === 'mod+k' || combo === 'mod+p') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(!isOpen);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [isOpen]);

  // Focus search input whenever opened
  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setActiveIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  const allActions = useMemo(() => defaultActionRegistry.list(), [isOpen]);

  const filteredActions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return allActions;
    }
    return allActions.filter((action) => {
      return (
        action.id.toLowerCase().includes(query) ||
        action.category.toLowerCase().includes(query) ||
        action.activeCombos.some((c) => c.toLowerCase().includes(query))
      );
    });
  }, [allActions, searchQuery]);

  // Group filtered actions by category
  const groupedActions = useMemo(() => {
    const groups: { category: ActionCategory; actions: RegisteredAction[] }[] = [];
    for (const cat of ACTION_CATEGORIES) {
      const items = filteredActions.filter((a) => a.category === cat);
      if (items.length > 0) {
        groups.push({ category: cat, actions: items });
      }
    }
    return groups;
  }, [filteredActions]);

  // Flattened array for index-based keyboard navigation
  const flatItems = useMemo(() => {
    const items: RegisteredAction[] = [];
    for (const group of groupedActions) {
      items.push(...group.actions);
    }
    return items;
  }, [groupedActions]);

  // Ensure active index stays within bounds
  useEffect(() => {
    if (activeIndex >= flatItems.length) {
      setActiveIndex(Math.max(0, flatItems.length - 1));
    }
  }, [flatItems.length, activeIndex]);

  const handleExecute = (action: RegisteredAction): void => {
    setOpen(false);
    void defaultActionRegistry.execute(action.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (flatItems.length > 0 ? (prev + 1) % flatItems.length : 0));
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        flatItems.length > 0 ? (prev - 1 + flatItems.length) % flatItems.length : 0
      );
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const current = flatItems[activeIndex];
      if (current) {
        handleExecute(current);
      }
    }
  };

  if (!isOpen) {
    return null;
  }

  let itemCounter = 0;

  return (
    <div
      className="zv-command-palette-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setOpen(false);
        }
      }}
    >
      <div
        className="zv-command-palette"
        role="dialog"
        aria-modal="true"
        aria-label={t('commandPalette.title')}
        onKeyDown={handleKeyDown}
      >
        <div className="zv-command-palette__search-wrapper">
          <Icon name="chrome.search" size={18} />
          <input
            ref={inputRef}
            type="text"
            className="zv-command-palette__input"
            placeholder={t('commandPalette.placeholder')}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setActiveIndex(0);
            }}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="zv-command-palette-list"
            aria-activedescendant={
              flatItems[activeIndex] ? `zv-cmd-item-${flatItems[activeIndex]?.id}` : undefined
            }
          />
          <Kbd>Esc</Kbd>
        </div>

        <ul
          id="zv-command-palette-list"
          ref={listRef}
          className="zv-command-palette__list"
          role="listbox"
        >
          {flatItems.length === 0 ? (
            <div className="zv-command-palette__empty">{t('commandPalette.empty')}</div>
          ) : (
            groupedActions.map((group) => {
              const catKey = `commandPalette.category.${group.category}` as TranslationKey;
              return (
                <div key={group.category} role="group" aria-label={group.category}>
                  <div className="zv-command-palette__group-heading">{t(catKey)}</div>
                  {group.actions.map((action) => {
                    const currentIndex = itemCounter++;
                    const isActive = currentIndex === activeIndex;
                    return (
                      <li
                        key={action.id}
                        id={`zv-cmd-item-${action.id}`}
                        role="option"
                        aria-selected={isActive}
                        className={`zv-command-palette__item ${
                          isActive ? 'zv-command-palette__item--active' : ''
                        }`}
                        onClick={() => handleExecute(action)}
                        onMouseEnter={() => setActiveIndex(currentIndex)}
                      >
                        <div className="zv-command-palette__item-label">
                          <span>{action.id}</span>
                        </div>
                        <TipKeybindLabel actionId={action.id} />
                      </li>
                    );
                  })}
                </div>
              );
            })
          )}
        </ul>

        <div className="zv-command-palette__footer">
          <div className="zv-command-palette__footer-hints">
            <span>
              <Kbd>↑</Kbd> <Kbd>↓</Kbd> {t('palette.hint.navigate')}
            </span>
            <span>
              <Kbd>↵</Kbd> {t('palette.hint.execute')}
            </span>
          </div>
          <span>{t('palette.footer.commandsCount', { count: flatItems.length })}</span>
        </div>
      </div>
    </div>
  );
}
