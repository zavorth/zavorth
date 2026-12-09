// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  ackSessionViewed,
  computeSessionTriageStatus,
  getTriagePillCounts,
  markSessionFailed,
  markSessionUnreadFinished,
  resetSessionUnreadForTests,
} from '@/core/session/sessionUnreadStore';
import {
  $sessionSlices,
  createInitialSessionSlice,
  publishSessionSlice,
} from '@/core/session/sessionSliceStore';
import { ValueRequestDock } from '@/presentation/zones/composer/ApprovalDock';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('P0 — Sidebar Triage Truth & Write-Only Secret Dock', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    resetSessionUnreadForTests();
    $sessionSlices.set({});
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('tracks failed, background working, and unread triage priority accurately', () => {
    markSessionUnreadFinished('sess-unread');
    markSessionFailed('sess-failed');
    publishSessionSlice('sess-working', {
      ...createInitialSessionSlice('sess-working'),
      busy: true,
    });

    expect(computeSessionTriageStatus('sess-failed')).toBe('failed');
    expect(computeSessionTriageStatus('sess-working')).toBe('working');
    expect(computeSessionTriageStatus('sess-unread')).toBe('unread');
    expect(computeSessionTriageStatus('sess-idle')).toBe('ready');

    const counts = getTriagePillCounts(['sess-failed', 'sess-working', 'sess-unread', 'sess-idle']);
    expect(counts).toEqual({
      all: 4,
      needsAttention: 1,
      working: 1,
      unread: 1,
    });

    ackSessionViewed('sess-failed');
    expect(computeSessionTriageStatus('sess-failed')).toBe('ready');
  });

  it('toggles secret visibility cleanly inside ValueRequestDock', async () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <ValueRequestDock
            id="req-1"
            kind="secret"
            keyName="OPENAI_API_KEY"
            onSubmit={onSubmit}
            onCancel={onCancel}
          />
        </I18nProvider>,
      );
    });

    const input = container.querySelector('[data-testid="secret-input"]') as HTMLInputElement;
    const toggle = container.querySelector('[data-testid="secret-toggle-visibility"]') as HTMLButtonElement;
    expect(input.type).toBe('password');

    await act(async () => {
      toggle.click();
    });
    expect(input.type).toBe('text');
  });
});
