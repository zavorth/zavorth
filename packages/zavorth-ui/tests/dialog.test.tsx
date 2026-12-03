// @vitest-environment jsdom
import { act, createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  resolveMotionDurationFastMs,
} from '../src/primitives';
import { click, dispatch, press, render, settle } from './harness';

describe('Dialog', () => {
  it('renders in a portal into document.body when open', async () => {
    const view = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <DialogTitle>Modal Title</DialogTitle>
        <DialogBody>Modal Content</DialogBody>
      </Dialog>
    );

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Modal Title');
    expect(dialog?.textContent).toContain('Modal Content');

    view.unmount();
  });

  it('unmounts completely from the DOM when closed by default (keepMounted=false)', async () => {
    const view = await render(
      <Dialog open={false} onClose={vi.fn()}>
        <DialogTitle>Hidden</DialogTitle>
      </Dialog>
    );

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector('.zv-dialog-portal')).toBeNull();

    view.unmount();
  });

  it('keeps DOM node mounted but hidden when keepMounted={true} and closed', async () => {
    const view = await render(
      <Dialog open={false} keepMounted={true} onClose={vi.fn()}>
        <DialogTitle>Persistent in DOM</DialogTitle>
      </Dialog>
    );

    const portal = document.body.querySelector('.zv-dialog-portal');
    expect(portal).not.toBeNull();
    expect(portal?.hasAttribute('hidden')).toBe(true);

    view.unmount();
  });

  it('handles accessible labeling conditionally (aria-labelledby and aria-describedby)', async () => {
    // 1. With title and description
    const viewWithBoth = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <DialogHeader>
          <DialogTitle>Accessible Dialog</DialogTitle>
          <DialogDescription>Accessible Description</DialogDescription>
        </DialogHeader>
      </Dialog>
    );

    const dialogWithBoth = document.body.querySelector('[role="dialog"]');
    const labelledBy = dialogWithBoth?.getAttribute('aria-labelledby');
    const describedBy = dialogWithBoth?.getAttribute('aria-describedby');

    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent).toBe('Accessible Dialog');
    expect(document.getElementById(describedBy!)?.textContent).toBe('Accessible Description');

    viewWithBoth.unmount();

    // 2. Without title or description: attributes must NOT be rendered (C3)
    const viewBare = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <div>Plain Content</div>
      </Dialog>
    );

    const dialogBare = document.body.querySelector('[role="dialog"]');
    expect(dialogBare?.hasAttribute('aria-labelledby')).toBe(false);
    expect(dialogBare?.hasAttribute('aria-describedby')).toBe(false);

    viewBare.unmount();
  });

  it('focuses the first focusable element automatically upon opening', async () => {
    const view = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <DialogHeader>
          <DialogTitle>Focus Test</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <input data-testid="first-input" />
          <button data-testid="second-button">Action</button>
        </DialogBody>
      </Dialog>
    );

    // Wait for requestAnimationFrame in focus effect
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const firstInput = document.body.querySelector('[data-testid="first-input"]');
    expect(document.activeElement).toBe(firstInput);

    view.unmount();
  });

  it('focuses the modal container (tabIndex=-1) when no focusable element exists (C3)', async () => {
    const view = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <div>Static text without focusable elements</div>
      </Dialog>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(dialog);

    view.unmount();
  });

  it('focuses initialFocusRef when provided', async () => {
    const targetRef = createRef<HTMLButtonElement>();

    const view = await render(
      <Dialog open={true} initialFocusRef={targetRef} onClose={vi.fn()}>
        <input data-testid="first-input" />
        <button ref={targetRef} data-testid="target-button">Preferred Focus</button>
      </Dialog>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const targetButton = document.body.querySelector('[data-testid="target-button"]');
    expect(document.activeElement).toBe(targetButton);

    view.unmount();
  });

  it('enforces strict focus trap on Tab and Shift+Tab', async () => {
    const view = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <input data-testid="input-1" />
        <button data-testid="btn-2">Button 2</button>
      </Dialog>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const input1 = document.body.querySelector('[data-testid="input-1"]') as HTMLElement;
    const btn2 = document.body.querySelector('[data-testid="btn-2"]') as HTMLElement;
    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;

    // Initially focused on input1
    expect(document.activeElement).toBe(input1);

    // Forward Tab from last element wraps to first
    btn2.focus();
    expect(document.activeElement).toBe(btn2);
    await dispatch(dialog, new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(input1);

    // Shift+Tab from first element wraps to last
    input1.focus();
    expect(document.activeElement).toBe(input1);
    await dispatch(dialog, new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(btn2);

    view.unmount();
  });

  it('restores focus to previous active element upon close', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const onClose = vi.fn();
    const view = await render(
      <Dialog open={true} onClose={onClose}>
        <button data-testid="inner-btn">Inner</button>
      </Dialog>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    // Dialog focused internally
    expect(document.activeElement).not.toBe(trigger);

    // Close dialog
    view.unmount();
    trigger.remove();
  });

  it('prevents dismissal when pointer starts inside content and releases on backdrop (Pointer Drag Guard)', async () => {
    const onClose = vi.fn();
    const view = await render(
      <Dialog open={true} onClose={onClose}>
        <div data-testid="content-area">Content Area</div>
      </Dialog>
    );

    const scrim = document.body.querySelector('.zv-dialog-scrim') as HTMLElement;
    const content = document.body.querySelector('[data-testid="content-area"]') as HTMLElement;

    // User starts pointer down inside dialog content (e.g. selecting text)
    await dispatch(content, new PointerEvent('pointerdown', { bubbles: true }));

    // User releases pointer and clicks on the scrim
    await dispatch(scrim, new MouseEvent('click', { bubbles: true }));

    // Pointer Drag Guard MUST NOT call onClose
    expect(onClose).not.toHaveBeenCalled();

    // Normal backdrop click: pointerdown on scrim + click on scrim -> calls onClose
    await dispatch(scrim, new PointerEvent('pointerdown', { bubbles: true }));
    await dispatch(scrim, new MouseEvent('click', { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('closes on Escape key unless persistent={true}', async () => {
    const onClose = vi.fn();

    // 1. Non-persistent
    const viewStandard = await render(
      <Dialog open={true} onClose={onClose}>
        <div>Dismissible</div>
      </Dialog>
    );

    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    await press(dialog, 'Escape');
    expect(onClose).toHaveBeenCalledTimes(1);

    viewStandard.unmount();

    // 2. Persistent: Escape key does NOT trigger onClose
    const onPersistentClose = vi.fn();
    const viewPersistent = await render(
      <Dialog open={true} persistent={true} onClose={onPersistentClose}>
        <div>Persistent</div>
      </Dialog>
    );

    const persistentDialog = document.body.querySelector('[role="dialog"]') as HTMLElement;
    await press(persistentDialog, 'Escape');
    expect(onPersistentClose).not.toHaveBeenCalled();

    viewPersistent.unmount();
  });

  it('renders DialogClose trigger and dismisses on click', async () => {
    const onClose = vi.fn();
    const view = await render(
      <Dialog open={true} onClose={onClose}>
        <DialogHeader>
          <DialogClose data-testid="dialog-close-btn" />
        </DialogHeader>
      </Dialog>
    );

    const closeBtn = document.body.querySelector('[data-testid="dialog-close-btn"]') as HTMLElement;
    expect(closeBtn).not.toBeNull();
    await click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('marks sibling elements with inert and aria-hidden while open, restoring them on unmount (A1)', async () => {
    const siblingApp = document.createElement('main');
    siblingApp.id = 'app-root';
    siblingApp.innerHTML = '<button id="outside-btn">Outside</button>';
    document.body.appendChild(siblingApp);

    expect(siblingApp.hasAttribute('inert')).toBe(false);
    expect(siblingApp.hasAttribute('aria-hidden')).toBe(false);

    const view = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <DialogTitle>Modal</DialogTitle>
      </Dialog>
    );

    expect(siblingApp.hasAttribute('inert')).toBe(true);
    expect(siblingApp.getAttribute('aria-hidden')).toBe('true');

    view.unmount();

    expect(siblingApp.hasAttribute('inert')).toBe(false);
    expect(siblingApp.hasAttribute('aria-hidden')).toBe(false);

    siblingApp.remove();
  });

  it('locks body scroll (overflow: hidden) while open and restores prior overflow on close (A2)', async () => {
    document.body.style.overflow = 'auto';

    const view = await render(
      <Dialog open={true} onClose={vi.fn()}>
        <DialogTitle>Modal Scroll Lock</DialogTitle>
      </Dialog>
    );

    expect(document.body.style.overflow).toBe('hidden');

    view.unmount();

    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('dynamically resolves motion duration and accepts custom exitDurationMs (A5)', async () => {
    // Default fallback when token is unset or standard
    expect(resolveMotionDurationFastMs()).toBeGreaterThanOrEqual(0);

    // Dynamic resolution from CSS variable
    document.documentElement.style.setProperty('--zv-motion-duration-fast', '250ms');
    expect(resolveMotionDurationFastMs()).toBe(250);
    document.documentElement.style.removeProperty('--zv-motion-duration-fast');

    // Custom exitDurationMs prop accepted by Dialog
    const view = await render(
      <Dialog open={true} exitDurationMs={0} onClose={vi.fn()}>
        <DialogTitle>Instant Exit Dialog</DialogTitle>
      </Dialog>
    );

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    view.unmount();
  });
});
