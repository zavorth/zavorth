// @vitest-environment jsdom
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../src/primitives';
import { click, dispatch, press, render, settle } from './harness';

describe('Sheet', () => {
  it('renders in a portal into document.body when open', async () => {
    const view = await render(
      <Sheet open={true} onClose={vi.fn()} side="right">
        <SheetTitle>Sheet Title</SheetTitle>
        <SheetBody>Sheet Content</SheetBody>
      </Sheet>
    );

    const sheet = document.body.querySelector('[role="dialog"]');
    expect(sheet).not.toBeNull();
    expect(sheet?.classList.contains('zv-sheet--right')).toBe(true);
    expect(sheet?.textContent).toContain('Sheet Title');
    expect(sheet?.textContent).toContain('Sheet Content');

    view.unmount();
  });

  it('unmounts completely from the DOM when closed by default (keepMounted=false)', async () => {
    const view = await render(
      <Sheet open={false} onClose={vi.fn()}>
        <SheetTitle>Hidden</SheetTitle>
      </Sheet>
    );

    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector('.zv-sheet-portal')).toBeNull();

    view.unmount();
  });

  it('keeps DOM node mounted but hidden when keepMounted={true} and closed', async () => {
    const view = await render(
      <Sheet open={false} keepMounted={true} onClose={vi.fn()}>
        <SheetTitle>Persistent Sheet</SheetTitle>
      </Sheet>
    );

    const portal = document.body.querySelector('.zv-sheet-portal');
    expect(portal).not.toBeNull();
    expect(portal?.hasAttribute('hidden')).toBe(true);

    view.unmount();
  });

  it('renders side variants correctly (bottom, top, left, right)', async () => {
    for (const side of ['bottom', 'top', 'left', 'right'] as const) {
      const view = await render(
        <Sheet open={true} side={side} onClose={vi.fn()}>
          <div>{side} Content</div>
        </Sheet>
      );

      const sheet = document.body.querySelector('[role="dialog"]');
      expect(sheet?.classList.contains(`zv-sheet--${side}`)).toBe(true);

      view.unmount();
    }
  });

  it('handles accessible labeling conditionally (aria-labelledby and aria-describedby)', async () => {
    const viewWithBoth = await render(
      <Sheet open={true} onClose={vi.fn()} title="Header Title" description="Header Description">
        <div>Body</div>
      </Sheet>
    );

    const sheetWithBoth = document.body.querySelector('[role="dialog"]');
    const labelledBy = sheetWithBoth?.getAttribute('aria-labelledby');
    const describedBy = sheetWithBoth?.getAttribute('aria-describedby');

    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent).toBe('Header Title');
    expect(document.getElementById(describedBy!)?.textContent).toBe('Header Description');

    viewWithBoth.unmount();

    const viewBare = await render(
      <Sheet open={true} onClose={vi.fn()}>
        <div>Plain Content</div>
      </Sheet>
    );

    const sheetBare = document.body.querySelector('[role="dialog"]');
    expect(sheetBare?.hasAttribute('aria-labelledby')).toBe(false);
    expect(sheetBare?.hasAttribute('aria-describedby')).toBe(false);

    viewBare.unmount();
  });

  it('focuses the first focusable element automatically upon opening', async () => {
    const view = await render(
      <Sheet open={true} onClose={vi.fn()}>
        <input data-testid="sheet-input" />
        <button data-testid="sheet-btn">Action</button>
      </Sheet>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const input = document.body.querySelector('[data-testid="sheet-input"]');
    expect(document.activeElement).toBe(input);

    view.unmount();
  });

  it('focuses the sheet container (tabIndex=-1) when no focusable element exists', async () => {
    const view = await render(
      <Sheet open={true} onClose={vi.fn()}>
        <div>Static text</div>
      </Sheet>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const sheet = document.body.querySelector('[role="dialog"]');
    expect(sheet?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(sheet);

    view.unmount();
  });

  it('focuses initialFocusRef when provided', async () => {
    const targetRef = createRef<HTMLButtonElement>();

    const view = await render(
      <Sheet open={true} initialFocusRef={targetRef} onClose={vi.fn()}>
        <input data-testid="first-input" />
        <button ref={targetRef} data-testid="target-btn">Target</button>
      </Sheet>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const targetBtn = document.body.querySelector('[data-testid="target-btn"]');
    expect(document.activeElement).toBe(targetBtn);

    view.unmount();
  });

  it('enforces strict focus trap on Tab and Shift+Tab', async () => {
    const view = await render(
      <Sheet open={true} onClose={vi.fn()}>
        <input data-testid="in-1" />
        <button data-testid="btn-2">Btn 2</button>
      </Sheet>
    );

    await new Promise((resolve) => requestAnimationFrame(resolve));
    await settle();

    const in1 = document.body.querySelector('[data-testid="in-1"]') as HTMLElement;
    const btn2 = document.body.querySelector('[data-testid="btn-2"]') as HTMLElement;
    const sheet = document.body.querySelector('[role="dialog"]') as HTMLElement;

    expect(document.activeElement).toBe(in1);

    btn2.focus();
    expect(document.activeElement).toBe(btn2);
    await dispatch(sheet, new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(in1);

    in1.focus();
    expect(document.activeElement).toBe(in1);
    await dispatch(sheet, new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(btn2);

    view.unmount();
  });

  it('marks sibling elements with inert and aria-hidden while open, restoring on unmount', async () => {
    const siblingApp = document.createElement('main');
    siblingApp.id = 'app-root-sheet';
    siblingApp.innerHTML = '<button id="outside-sheet-btn">Outside</button>';
    document.body.appendChild(siblingApp);

    expect(siblingApp.hasAttribute('inert')).toBe(false);
    expect(siblingApp.hasAttribute('aria-hidden')).toBe(false);

    const view = await render(
      <Sheet open={true} onClose={vi.fn()}>
        <SheetTitle>Sheet</SheetTitle>
      </Sheet>
    );

    expect(siblingApp.hasAttribute('inert')).toBe(true);
    expect(siblingApp.getAttribute('aria-hidden')).toBe('true');

    view.unmount();

    expect(siblingApp.hasAttribute('inert')).toBe(false);
    expect(siblingApp.hasAttribute('aria-hidden')).toBe(false);

    siblingApp.remove();
  });

  it('locks body scroll while open and restores on unmount', async () => {
    document.body.style.overflow = 'auto';

    const view = await render(
      <Sheet open={true} onClose={vi.fn()}>
        <SheetTitle>Scroll Test</SheetTitle>
      </Sheet>
    );

    expect(document.body.style.overflow).toBe('hidden');

    view.unmount();

    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('prevents dismissal when pointer starts inside content and releases on backdrop (Pointer Drag Guard)', async () => {
    const onClose = vi.fn();
    const view = await render(
      <Sheet open={true} onClose={onClose}>
        <div data-testid="sheet-content">Content</div>
      </Sheet>
    );

    const scrim = document.body.querySelector('.zv-sheet-scrim') as HTMLElement;
    const content = document.body.querySelector('[data-testid="sheet-content"]') as HTMLElement;

    await dispatch(content, new PointerEvent('pointerdown', { bubbles: true }));
    await dispatch(scrim, new MouseEvent('click', { bubbles: true }));

    expect(onClose).not.toHaveBeenCalled();

    await dispatch(scrim, new PointerEvent('pointerdown', { bubbles: true }));
    await dispatch(scrim, new MouseEvent('click', { bubbles: true }));

    expect(onClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('closes on Escape key unless persistent={true}', async () => {
    const onClose = vi.fn();

    const viewStandard = await render(
      <Sheet open={true} onClose={onClose}>
        <div>Dismissible</div>
      </Sheet>
    );

    const sheet = document.body.querySelector('[role="dialog"]') as HTMLElement;
    await press(sheet, 'Escape');
    expect(onClose).toHaveBeenCalledTimes(1);

    viewStandard.unmount();

    const onPersistentClose = vi.fn();
    const viewPersistent = await render(
      <Sheet open={true} persistent={true} onClose={onPersistentClose}>
        <div>Persistent</div>
      </Sheet>
    );

    const persistentSheet = document.body.querySelector('[role="dialog"]') as HTMLElement;
    await press(persistentSheet, 'Escape');
    expect(onPersistentClose).not.toHaveBeenCalled();

    viewPersistent.unmount();
  });

  it('renders SheetClose trigger and dismisses on click', async () => {
    const onClose = vi.fn();
    const view = await render(
      <Sheet open={true} onClose={onClose}>
        <SheetHeader>
          <SheetClose data-testid="sheet-close-btn" />
        </SheetHeader>
      </Sheet>
    );

    const closeBtn = document.body.querySelector('[data-testid="sheet-close-btn"]') as HTMLElement;
    expect(closeBtn).not.toBeNull();
    await click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });
});
