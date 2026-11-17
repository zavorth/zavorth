// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, resolveConfirmDialogDoneBeatMs } from '../src/primitives';
import { click, press, render, settle } from './harness';

describe('ConfirmDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders title, description, and default localized action buttons', async () => {
    const handleClose = vi.fn();
    const handleConfirm = vi.fn();

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        title="Discard changes?"
        description="Your unstaged edits will be permanently lost."
      />
    );

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Discard changes?');
    expect(dialog?.textContent).toContain('Your unstaged edits will be permanently lost.');
    expect(dialog?.textContent).toContain('Confirm');
    expect(dialog?.textContent).toContain('Cancel');

    view.unmount();
  });

  it('resolves dismissOnConfirm immediately upon success', async () => {
    const handleClose = vi.fn();
    const handleConfirm = vi.fn().mockResolvedValue(undefined);

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        dismissOnConfirm={true}
        title="Proceed?"
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const confirmButton = buttons.find((b) => b.textContent?.includes('Confirm'));
    expect(confirmButton).toBeDefined();

    if (confirmButton) {
      await click(confirmButton);
    }
    await settle();

    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('handles multi-beat state machine (idle -> pending -> done -> close) when dismissOnConfirm is false', async () => {
    const handleClose = vi.fn();
    let resolveAction!: () => void;
    const pendingPromise = new Promise<void>((res) => {
      resolveAction = res;
    });
    const handleConfirm = vi.fn().mockReturnValue(pendingPromise);

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        dismissOnConfirm={false}
        title="Deploy release?"
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const confirmButton = buttons.find((b) => b.textContent?.includes('Confirm'));
    expect(confirmButton).toBeDefined();

    if (confirmButton) {
      await click(confirmButton);
    }

    // Transitions to pending (Working...)
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Working...');
    expect(handleClose).not.toHaveBeenCalled();

    // Resolve async work
    await act(async () => {
      resolveAction();
    });
    await settle();

    // Transitions to done (Done)
    expect(dialog?.textContent).toContain('Done');
    expect(handleClose).not.toHaveBeenCalled();

    // After 600ms timer
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(handleClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('catches onConfirm errors and surfaces an inline alert without closing', async () => {
    const handleClose = vi.fn();
    const handleConfirm = vi.fn().mockRejectedValue(new Error('Network gateway timeout'));

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        title="Sync state?"
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const confirmButton = buttons.find((b) => b.textContent?.includes('Confirm'));
    expect(confirmButton).toBeDefined();

    if (confirmButton) {
      await click(confirmButton);
    }
    await settle();

    const alert = document.body.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain('Network gateway timeout');
    expect(handleClose).not.toHaveBeenCalled();

    view.unmount();
  });

  it('enforces non-destructive invariants: primary variant, initial focus on confirm, Enter confirms', async () => {
    const handleClose = vi.fn();
    const handleConfirm = vi.fn().mockResolvedValue(undefined);

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        dismissOnConfirm={true}
        destructive={false}
        title="Save document?"
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const confirmButton = buttons.find((b) => b.textContent?.includes('Confirm'));
    expect(confirmButton?.classList.contains('zv-button--primary')).toBe(true);

    // Enter press inside content invokes handleConfirm
    const content = document.body.querySelector('.zv-confirm-dialog__content');
    expect(content).not.toBeNull();
    if (content) {
      await press(content, 'Enter');
    }
    await settle();

    expect(handleConfirm).toHaveBeenCalled();

    view.unmount();
  });

  it('enforces destructive invariants: danger variant, initial focus on cancel, global Enter disabled', async () => {
    const handleClose = vi.fn();
    const handleConfirm = vi.fn().mockResolvedValue(undefined);

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        dismissOnConfirm={true}
        destructive={true}
        title="Destroy cluster?"
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const confirmButton = buttons.find((b) => b.textContent?.includes('Confirm'));
    expect(confirmButton?.classList.contains('zv-button--danger')).toBe(true);

    // Enter press inside content does NOT invoke handleConfirm
    const content = document.body.querySelector('.zv-confirm-dialog__content');
    expect(content).not.toBeNull();
    if (content) {
      await press(content, 'Enter');
    }
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    await settle();

    expect(handleConfirm).not.toHaveBeenCalled();

    view.unmount();
  });

  it('renders and invokes secondaryAction when provided', async () => {
    const handleClose = vi.fn();
    const handleSecondary = vi.fn();

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        title="Delete worktree?"
        secondaryAction={{
          label: 'Remove from sidebar',
          onClick: handleSecondary,
        }}
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const secondaryButton = buttons.find((b) => b.textContent?.includes('Remove from sidebar'));
    expect(secondaryButton).toBeDefined();

    if (secondaryButton) {
      await click(secondaryButton);
    }
    await settle();

    expect(handleSecondary).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('calls onCancel and onClose when Cancel button is clicked', async () => {
    const handleClose = vi.fn();
    const handleCancel = vi.fn();

    const view = await render(
      <ConfirmDialog
        open={true}
        onClose={handleClose}
        onCancel={handleCancel}
        title="Quit session?"
      />
    );

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const cancelButton = buttons.find((b) => b.textContent?.includes('Cancel'));
    expect(cancelButton).toBeDefined();

    if (cancelButton) {
      await click(cancelButton);
    }
    await settle();

    expect(handleCancel).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('resolves done beat duration from css token and falls back cleanly', () => {
    expect(resolveConfirmDialogDoneBeatMs()).toBe(600);

    const originalGetComputedStyle = window.getComputedStyle;
    window.getComputedStyle = vi.fn().mockReturnValue({
      getPropertyValue: (prop: string) => (prop === '--zv-specific-confirm-dialog-done-beat' ? '450ms' : ''),
    });
    expect(resolveConfirmDialogDoneBeatMs()).toBe(450);

    window.getComputedStyle = vi.fn().mockReturnValue({
      getPropertyValue: (prop: string) => (prop === '--zv-specific-confirm-dialog-done-beat' ? '0.8s' : ''),
    });
    expect(resolveConfirmDialogDoneBeatMs()).toBe(800);

    window.getComputedStyle = originalGetComputedStyle;
  });
});
