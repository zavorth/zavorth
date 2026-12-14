// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { approvalKeyAction } from '../../../packages/zavorth-ui/src/features/decision/approvalKeys.js';
import {
  $goalsBySession,
  applyGoalStatusText,
  clearSessionGoal,
  parseGoalStatus,
} from '../src/core/session/goals.js';
import { middleClickHandlers } from '../src/core/input/middleClick.js';

afterEach(() => {
  vi.useRealTimers();
  for (const sessionId of Object.keys($goalsBySession.get())) {
    clearSessionGoal(sessionId);
  }
});

describe('goal status parser', () => {
  it('parses the lifecycle lines', () => {
    expect(parseGoalStatus('⊙ Goal set (active): Ship the thing')?.status).toBe('active');
    expect(parseGoalStatus('⊙ Goal set (active): Ship the thing')?.title).toBe('Ship the thing');
    expect(parseGoalStatus('▶ Goal resumed: Ship the thing')?.status).toBe('active');
    expect(parseGoalStatus('⏳ Goal (parked): Waiting on CI')?.status).toBe('waiting');
    expect(parseGoalStatus('⏸ Goal paused: On hold')?.status).toBe('paused');
    expect(parseGoalStatus('✓ Goal done (3/3): Shipped')?.status).toBe('done');
  });

  it('falls back to the existing title for continuing lines', () => {
    const existing = { status: 'active' as const, title: 'Keep going', updatedAt: 1 };
    const parsed = parseGoalStatus('↻ Continuing toward goal', existing);
    expect(parsed?.status).toBe('active');
    expect(parsed?.title).toBe('Keep going');
  });

  it('clears explicitly and ignores unrelated text', () => {
    expect(parseGoalStatus('No active goal')).toBeNull();
    expect(parseGoalStatus('✓ Goal cleared')).toBeNull();
    expect(parseGoalStatus('some other status line')).toBeUndefined();
    expect(parseGoalStatus('')).toBeUndefined();
  });

  it('applies to the store and auto-clears done after retention', () => {
    vi.useFakeTimers();
    applyGoalStatusText('s1', '⊙ Goal set (active): Ship it');
    expect($goalsBySession.get()['s1']?.status).toBe('active');
    applyGoalStatusText('s1', '✓ Goal done (1/1): Ship it');
    expect($goalsBySession.get()['s1']?.status).toBe('done');
    vi.advanceTimersByTime(8001);
    expect($goalsBySession.get()['s1']).toBeUndefined();
  });

  it('drops done on hydrate and clears on explicit clear text', () => {
    applyGoalStatusText('s2', '✓ Goal done (1/1): Old', { hydrate: true });
    expect($goalsBySession.get()['s2']).toBeUndefined();

    applyGoalStatusText('s2', '⊙ Goal set (active): New');
    expect($goalsBySession.get()['s2']?.title).toBe('New');
    applyGoalStatusText('s2', 'No active goal');
    expect($goalsBySession.get()['s2']).toBeUndefined();
  });
});

describe('approvalKeyAction', () => {
  it('maps Enter to approve and Esc to reject', () => {
    expect(approvalKeyAction({ key: 'Enter' })).toBe('approve');
    expect(approvalKeyAction({ key: 'Escape' })).toBe('reject');
  });

  it('defers to modifiers, repeat, composition, editables and buttons', () => {
    expect(approvalKeyAction({ key: 'Enter', ctrlKey: true })).toBeNull();
    expect(approvalKeyAction({ key: 'Enter', repeat: true })).toBeNull();
    expect(approvalKeyAction({ key: 'Enter', isComposing: true })).toBeNull();
    expect(approvalKeyAction({ key: 'Enter', targetIsEditable: true })).toBeNull();
    expect(approvalKeyAction({ key: 'Enter', targetIsButton: true })).toBeNull();
    expect(approvalKeyAction({ key: 'x' })).toBeNull();
  });
});

describe('middleClickHandlers', () => {
  function fakeEvent(button: number, currentTarget: object) {
    return {
      button,
      currentTarget,
      preventDefault: vi.fn(),
    } as never;
  }

  it('fires only on an armed middle press released on the same target', () => {
    const onAction = vi.fn();
    const target = {};
    const handlers = middleClickHandlers(onAction);

    handlers.onPointerDown(fakeEvent(1, target));
    handlers.onPointerUp(fakeEvent(1, target));
    expect(onAction).toHaveBeenCalledOnce();

    handlers.onPointerDown(fakeEvent(1, target));
    handlers.onPointerUp(fakeEvent(1, {}));
    expect(onAction).toHaveBeenCalledOnce();

    handlers.onPointerDown(fakeEvent(0, target));
    handlers.onPointerUp(fakeEvent(0, target));
    expect(onAction).toHaveBeenCalledOnce();
  });

  it('prevents default on middle mousedown', () => {
    const handlers = middleClickHandlers(undefined);
    const event = fakeEvent(1, {});
    handlers.onMouseDown(event);
    expect((event as unknown as { preventDefault: ReturnType<typeof vi.fn> }).preventDefault).toHaveBeenCalledOnce();
  });
});
