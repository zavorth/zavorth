import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCompanionBridge } from './use-companion-bridge';

describe('useCompanionBridge', () => {
  let actionCallback: ((payload: { prompt: string; attachmentIds?: string[] }) => void) | null = null;
  const unsubscribeMock = vi.fn();

  beforeEach(() => {
    actionCallback = null;
    unsubscribeMock.mockClear();

    window.zavorthDesktop = {
      companion: {
        onAction: vi.fn((cb) => {
          actionCallback = cb;
          return unsubscribeMock;
        }),
      },
    } as unknown as typeof window.zavorthDesktop;
  });

  it('subscribes to companion onAction and invokes submitText with prompt', () => {
    const submitText = vi.fn();
    const { unmount } = renderHook(() => useCompanionBridge({ submitText }));

    expect(window.zavorthDesktop?.companion?.onAction).toHaveBeenCalledTimes(1);
    expect(actionCallback).toBeDefined();

    actionCallback?.({ prompt: 'Explain quantum computing architecture' });
    expect(submitText).toHaveBeenCalledWith('Explain quantum computing architecture');

    unmount();
    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('ignores empty or blank prompts', () => {
    const submitText = vi.fn();
    renderHook(() => useCompanionBridge({ submitText }));

    actionCallback?.({ prompt: '   ' });
    expect(submitText).not.toHaveBeenCalled();
  });
});
