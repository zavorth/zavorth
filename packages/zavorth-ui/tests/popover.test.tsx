// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Popover, resolveMotionDurationFastMs } from '../src/primitives';
import { click, dispatch, press, render, settle } from './harness';

describe('Popover', () => {
  it('renders anchored to trigger and manages aria attributes', async () => {
    const view = await render(
      <Popover
        defaultOpen={false}
        trigger={(props) => (
          <button data-testid="popover-trigger" {...props}>
            Open Popover
          </button>
        )}
      >
        <div data-testid="popover-body">Popover Content</div>
      </Popover>
    );

    const trigger = view.container.querySelector('[data-testid="popover-trigger"]') as HTMLElement;
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.querySelector('.zv-popover')).toBeNull();

    // Click trigger to open
    await click(trigger);
    await settle();

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const popover = document.body.querySelector('.zv-popover');
    expect(popover).not.toBeNull();
    expect(popover?.getAttribute('role')).toBe('dialog');
    expect(popover?.textContent).toContain('Popover Content');

    view.unmount();
  });

  it('moves focus into popover on open and restores to trigger on Escape', async () => {
    const onOpenChange = vi.fn();
    const view = await render(
      <Popover
        onOpenChange={onOpenChange}
        trigger={(props) => (
          <button data-testid="popover-trigger" {...props}>
            Toggle
          </button>
        )}
      >
        <input data-testid="popover-input" />
      </Popover>
    );

    const trigger = view.container.querySelector('[data-testid="popover-trigger"]') as HTMLElement;
    trigger.focus();
    await click(trigger);

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const input = document.body.querySelector('[data-testid="popover-input"]');
    expect(document.activeElement).toBe(input);

    const popover = document.body.querySelector('.zv-popover') as HTMLElement;
    await press(popover, 'Escape');
    await settle();

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(trigger);

    view.unmount();
  });

  it('closes on outside pointerdown and returns focus to trigger', async () => {
    const outsideBtn = document.createElement('button');
    outsideBtn.id = 'outside-action';
    document.body.appendChild(outsideBtn);

    const view = await render(
      <Popover
        defaultOpen={true}
        trigger={(props) => (
          <button data-testid="pop-trig" {...props}>
            Trig
          </button>
        )}
      >
        <div>Content</div>
      </Popover>
    );

    await settle();
    expect(document.body.querySelector('.zv-popover')).not.toBeNull();

    // Click outside
    await dispatch(outsideBtn, new PointerEvent('pointerdown', { bubbles: true }));
    await settle();

    const trigger = view.container.querySelector('[data-testid="pop-trig"]');
    expect(document.activeElement).toBe(trigger);

    view.unmount();
    outsideBtn.remove();
  });

  it('does NOT apply inert or scroll lock to siblings (guarantee of non-modal behavior)', async () => {
    const siblingApp = document.createElement('main');
    siblingApp.id = 'sibling-app';
    document.body.appendChild(siblingApp);

    document.body.style.overflow = 'visible';

    const view = await render(
      <Popover
        defaultOpen={true}
        trigger={(props) => <button {...props}>Trig</button>}
      >
        <div>Content</div>
      </Popover>
    );

    await settle();

    expect(siblingApp.hasAttribute('inert')).toBe(false);
    expect(siblingApp.hasAttribute('aria-hidden')).toBe(false);
    expect(document.body.style.overflow).toBe('visible');

    view.unmount();
    siblingApp.remove();
  });

  it('dynamically resolves motion duration and accepts custom exitDurationMs', async () => {
    // Dynamic token resolution
    document.documentElement.style.setProperty('--zv-motion-duration-fast', '180ms');
    expect(resolveMotionDurationFastMs()).toBe(180);
    document.documentElement.style.removeProperty('--zv-motion-duration-fast');

    // Custom exitDurationMs={0} provides immediate unmount on close
    const view = await render(
      <Popover
        defaultOpen={true}
        exitDurationMs={0}
        trigger={(props) => <button {...props}>Trigger</button>}
      >
        <div>Content</div>
      </Popover>
    );

    expect(document.body.querySelector('.zv-popover')).not.toBeNull();
    const trigger = view.container.querySelector('button') as HTMLElement;
    await click(trigger);
    await settle();

    expect(document.body.querySelector('.zv-popover')).toBeNull();
    view.unmount();
  });
});
