import type { KeyboardEvent as ReactKeyboardEvent, ReactElement, ReactNode, Ref } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/registry';
import { prefersReducedMotion } from '../motion';
import { cx } from '../utils/cx';

/** Where the menu content is anchored relative to the trigger. */
export type MenuAlign = 'start' | 'end';

/**
 * Props a host must spread onto its trigger element.
 *
 * The host owns the trigger markup; the menu owns the behaviour. Handing the
 * behaviour back as a plain props object keeps the menu usable from a chip, a
 * split button or a native `<button>` without a `cloneElement` dance.
 */
export interface MenuTriggerProps {
  /** Identifier that ties the trigger to the menu content. */
  readonly id: string;
  /** Opens or closes the menu. */
  readonly onClick: () => void;
  readonly 'aria-haspopup': 'menu';
  readonly 'aria-expanded': boolean;
  readonly 'aria-controls': string;
  /** Ref the menu uses to restore focus when it closes. */
  readonly ref: Ref<HTMLButtonElement>;
}

export interface MenuProps {
  /**
   * Renders the trigger. Receives the props the trigger must spread onto a
   * focusable button.
   */
  readonly trigger?: (props: MenuTriggerProps) => ReactElement;
  /** Controlled open state. When absent the menu owns its own state. */
  readonly open?: boolean;
  /** Initial open state when the menu owns its state. */
  readonly defaultOpen?: boolean;
  /** Called whenever the open state changes. */
  readonly onOpenChange?: (open: boolean) => void;
  /** Alignment of the content relative to the trigger. Defaults to `start`. */
  readonly align?: MenuAlign;
  readonly children?: ReactNode;
}

const EXIT_DURATION_MS = 160;

/**
 * A dropdown menu.
 *
 * The menu is the only way the product shows a transient list of actions. It
 * closes on escape, on outside pointer press, and on selection, and it moves
 * focus with the arrow keys so that it can be driven without a mouse.
 */
export function Menu({
  trigger,
  open,
  defaultOpen = false,
  onOpenChange,
  align = 'start',
  children,
}: MenuProps): ReactElement {
  const isControlled = open !== undefined;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(defaultOpen);
  const contentId = useId();
  const triggerId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isOpen = isControlled ? open : internalOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setInternalOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, [setOpen]);

  useEffect(() => {
    if (isOpen) {
      if (exitTimer.current !== null) {
        clearTimeout(exitTimer.current);
        exitTimer.current = null;
      }
      setMounted(true);
      return undefined;
    }
    if (!mounted) {
      return undefined;
    }
    if (prefersReducedMotion()) {
      setMounted(false);
      return undefined;
    }
    exitTimer.current = setTimeout(() => {
      setMounted(false);
      exitTimer.current = null;
    }, EXIT_DURATION_MS);
    return undefined;
  }, [isOpen, mounted]);

  useEffect(
    () => () => {
      if (exitTimer.current !== null) {
        clearTimeout(exitTimer.current);
        exitTimer.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen, setOpen]);

  useEffect(() => {
    if (!isOpen || !mounted) {
      return;
    }
    const focusable = contentRef.current?.querySelector<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    );
    focusable?.focus();
  }, [isOpen, mounted]);

  const onContentKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const items = Array.from(
        contentRef.current?.querySelectorAll<HTMLElement>(
          '[role="menuitem"]:not([aria-disabled="true"])',
        ) ?? [],
      );
      if (items.length === 0) {
        return;
      }
      const currentIndex = items.findIndex((item) => item === document.activeElement);

      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          close();
          return;
        case 'ArrowDown': {
          event.preventDefault();
          const next = items[(currentIndex + 1) % items.length];
          next?.focus();
          return;
        }
        case 'ArrowUp': {
          event.preventDefault();
          const next = items[(currentIndex - 1 + items.length) % items.length];
          next?.focus();
          return;
        }
        case 'Home': {
          event.preventDefault();
          items[0]?.focus();
          return;
        }
        case 'End': {
          event.preventDefault();
          items[items.length - 1]?.focus();
          return;
        }
        default:
          return;
      }
    },
    [close],
  );

  const triggerProps: MenuTriggerProps = {
    id: triggerId,
    onClick: () => setOpen(!isOpen),
    'aria-haspopup': 'menu',
    'aria-expanded': isOpen,
    'aria-controls': contentId,
    ref: triggerRef,
  };

  return (
    <div className="zv-menu" ref={rootRef}>
      {trigger?.(triggerProps)}
      {mounted ? (
        <div
          id={contentId}
          role="menu"
          ref={contentRef}
          className={cx(
            'zv-menu__content',
            align === 'end' && 'zv-menu__content--align-end',
            !isOpen && 'zv-menu__content--exiting',
          )}
          data-zv-motion={isOpen ? 'animating' : undefined}
          onKeyDown={onContentKeyDown}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export interface MenuItemProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Icon rendered before the label. */
  readonly icon?: IconName;
  /** Secondary line under the label. */
  readonly description?: ReactNode;
  /** Marks the item as the current choice. */
  readonly selected?: boolean;
  /** Called when the item is chosen. */
  readonly onSelect?: () => void;
  readonly children?: ReactNode;
}

/** One action inside a menu. */
export function MenuItem({
  icon,
  description,
  selected = false,
  disabled = false,
  onSelect,
  className,
  children,
  onClick,
  ...rest
}: MenuItemProps): ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      className={cx('zv-menu__item', className)}
      aria-selected={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={(event) => {
        onClick?.(event);
        if (!disabled) {
          onSelect?.();
        }
      }}
      {...rest}
    >
      {icon ? <Icon name={icon} size={15} /> : null}
      <span className="zv-menu__item-label">
        <span className="zv-menu__item-text">{children}</span>
        {description ? <span className="zv-menu__item-description">{description}</span> : null}
      </span>
    </button>
  );
}

export interface MenuSeparatorProps {
  readonly className?: string;
}

/** A horizontal rule between groups of menu items. */
export function MenuSeparator({ className }: MenuSeparatorProps): ReactElement {
  return <hr className={cx('zv-menu__separator', className)} />;
}
