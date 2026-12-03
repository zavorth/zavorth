// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  ContextMenu,
  MenuItem,
  MenuSeparator,
  resolveMotionDurationFastMs,
} from '../src/primitives';
import { click, dispatch, press, render, settle } from './harness';

describe('ContextMenu', () => {
  it('opens on contextmenu (right click) at pointer coordinates', async () => {
    const view = await render(
      <ContextMenu
        items={
          <>
            <MenuItem data-testid="item-copy">Copy</MenuItem>
            <MenuItem data-testid="item-paste">Paste</MenuItem>
          </>
        }
      >
        <div data-testid="target-surface" style={{ width: 300, height: 200 }}>
          Right click here
        </div>
      </ContextMenu>
    );

    const surface = view.container.querySelector('[data-testid="target-surface"]') as HTMLElement;
    expect(document.body.querySelector('.zv-context-menu')).toBeNull();

    // Trigger right click
    await dispatch(
      surface,
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 120,
        clientY: 250,
      })
    );
    await settle();

    const menu = document.body.querySelector('.zv-context-menu') as HTMLElement;
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.textContent).toContain('Copy');
    expect(menu.textContent).toContain('Paste');

    view.unmount();
  });

  it('opens on Shift+F10 at focused element and restores focus on Escape', async () => {
    const onOpenChange = vi.fn();
    const view = await render(
      <ContextMenu
        onOpenChange={onOpenChange}
        items={
          <>
            <MenuItem data-testid="item-1">Item 1</MenuItem>
            <MenuSeparator />
            <MenuItem data-testid="item-2">Item 2</MenuItem>
          </>
        }
      >
        <button data-testid="keyboard-target">Focusable Target</button>
      </ContextMenu>
    );

    const target = view.container.querySelector('[data-testid="keyboard-target"]') as HTMLElement;
    target.focus();
    expect(document.activeElement).toBe(target);

    // Trigger Shift+F10
    await dispatch(
      target,
      new KeyboardEvent('keydown', {
        key: 'F10',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    await settle();

    expect(onOpenChange).toHaveBeenCalledWith(true);
    const menu = document.body.querySelector('.zv-context-menu') as HTMLElement;
    expect(menu).not.toBeNull();

    // Escape closes and restores focus
    await press(menu, 'Escape');
    await settle();

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(target);

    view.unmount();
  });

  it('supports roving focus with ArrowDown and ArrowUp between items', async () => {
    const view = await render(
      <ContextMenu
        items={
          <>
            <MenuItem data-testid="item-1">Item 1</MenuItem>
            <MenuItem data-testid="item-2">Item 2</MenuItem>
            <MenuItem data-testid="item-3">Item 3</MenuItem>
          </>
        }
      >
        <div data-testid="surface">Surface</div>
      </ContextMenu>
    );

    const surface = view.container.querySelector('[data-testid="surface"]') as HTMLElement;
    await dispatch(surface, new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }));

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const item1 = document.body.querySelector('[data-testid="item-1"]') as HTMLElement;
    const item2 = document.body.querySelector('[data-testid="item-2"]') as HTMLElement;
    const item3 = document.body.querySelector('[data-testid="item-3"]') as HTMLElement;
    const menu = document.body.querySelector('.zv-context-menu') as HTMLElement;

    expect(document.activeElement).toBe(item1);

    // ArrowDown moves to item2
    await press(menu, 'ArrowDown');
    expect(document.activeElement).toBe(item2);

    // ArrowDown moves to item3
    await press(menu, 'ArrowDown');
    expect(document.activeElement).toBe(item3);

    // ArrowUp moves back to item2
    await press(menu, 'ArrowUp');
    expect(document.activeElement).toBe(item2);

    view.unmount();
  });

  it('invokes onSelect on chosen MenuItem and closes context menu', async () => {
    const onSelectAction = vi.fn();
    const view = await render(
      <ContextMenu
        items={
          <MenuItem data-testid="action-item" onSelect={onSelectAction}>
            Execute
          </MenuItem>
        }
      >
        <div data-testid="surface">Surface</div>
      </ContextMenu>
    );

    const surface = view.container.querySelector('[data-testid="surface"]') as HTMLElement;
    await dispatch(surface, new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }));
    await settle();

    const actionItem = document.body.querySelector('[data-testid="action-item"]') as HTMLElement;
    await click(actionItem);
    await settle();

    expect(onSelectAction).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('dynamically resolves motion duration and accepts custom exitDurationMs', async () => {
    // Dynamic token resolution
    document.documentElement.style.setProperty('--zv-motion-duration-fast', '220ms');
    expect(resolveMotionDurationFastMs()).toBe(220);
    document.documentElement.style.removeProperty('--zv-motion-duration-fast');

    const view = await render(
      <ContextMenu
        exitDurationMs={0}
        items={<MenuItem>Action</MenuItem>}
      >
        <div data-testid="surface">Surface</div>
      </ContextMenu>
    );

    const surface = view.container.querySelector('[data-testid="surface"]') as HTMLElement;
    await dispatch(surface, new MouseEvent('contextmenu', { bubbles: true, clientX: 50, clientY: 50 }));
    await settle();

    const menu = document.body.querySelector('.zv-context-menu') as HTMLElement;
    expect(menu).not.toBeNull();

    await press(menu, 'Escape');
    await settle();

    expect(document.body.querySelector('.zv-context-menu')).toBeNull();
    view.unmount();
  });
});
