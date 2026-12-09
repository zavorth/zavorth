// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { HoldButton } from '../src/primitives/HoldButton';
import { resolveAvatarMoodForTool } from '../src/features/bots/resolveAvatarMoodForTool';
import { computeNextRevealedLength } from '../src/features/chat/useStreamingReveal';

describe('Wave 1 micro-interactions and streaming ergonomics', () => {
  it('maps live tool names and runtime states to semantic avatar moods', () => {
    expect(resolveAvatarMoodForTool({ activeToolName: 'grep_search' })).toBe('searching');
    expect(resolveAvatarMoodForTool({ activeToolName: 'browser_navigate' })).toBe('browsing');
    expect(resolveAvatarMoodForTool({ activeToolName: 'edit_file' })).toBe('editing');
    expect(resolveAvatarMoodForTool({ activeToolName: 'run_shell_command' })).toBe('running');
    expect(resolveAvatarMoodForTool({ activeToolName: 'spawn_subagent' })).toBe('delegating');
    expect(resolveAvatarMoodForTool({ isWaitingApproval: true })).toBe('waiting');
    expect(resolveAvatarMoodForTool({ hasError: true })).toBe('failed');
    expect(resolveAvatarMoodForTool({ isStreaming: true })).toBe('thinking');
    expect(resolveAvatarMoodForTool({})).toBe('idle');
  });

  it('accelerates streaming reveal smoothly when backlog exceeds catch-up window', () => {
    const slowStep = computeNextRevealedLength(0, 20, 100, 120);
    const largeBacklogStep = computeNextRevealedLength(0, 2000, 100, 120);
    expect(slowStep).toBe(12);
    expect(largeBacklogStep).toBeGreaterThan(400);
    expect(largeBacklogStep).toBeLessThanOrEqual(2000);
  });

  it('HoldButton fires onConfirm only after holding full duration and cancels on early release', () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      const onConfirm = vi.fn();
      act(() => {
        root.render(
          <HoldButton holdDurationMs={300} onConfirm={onConfirm}>
            Remove
          </HoldButton>,
        );
      });
      const btn = container.querySelector('button')!;
      expect(btn).toBeTruthy();

      act(() => {
        btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      });
      act(() => {
        vi.advanceTimersByTime(120);
        btn.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
        vi.advanceTimersByTime(500);
      });
      expect(onConfirm).not.toHaveBeenCalled();

      act(() => {
        btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
      });
      act(() => {
        vi.advanceTimersByTime(360);
      });
      expect(onConfirm).toHaveBeenCalledTimes(1);
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.useRealTimers();
    }
  });
});
