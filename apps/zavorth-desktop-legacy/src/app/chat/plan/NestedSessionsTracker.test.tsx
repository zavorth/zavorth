import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  $nestedSessionsByParent,
  completeNestedSession,
  spawnNestedSession,
} from '@/store/nested-sessions';
import * as sideChat from '@/store/side-chat';

import { NestedSessionsTracker } from './NestedSessionsTracker';

describe('NestedSessionsTracker', () => {
  const sessionId = 'test-session-42';

  beforeEach(() => {
    $nestedSessionsByParent.set({});
  });

  it('renders nothing when there are no nested sessions for the active session', () => {
    const { container } = render(<NestedSessionsTracker sessionId={sessionId} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nested session details when spawned', () => {
    spawnNestedSession(sessionId, 'Security Auditor', 'Scan dependencies for zero-days');

    render(<NestedSessionsTracker sessionId={sessionId} />);

    expect(screen.getByText('Nested Sessions Coordinator')).toBeDefined();
    expect(screen.getByText('Security Auditor')).toBeDefined();
    expect(screen.getByText('Scan dependencies for zero-days')).toBeDefined();
    expect(screen.getByText('Stop')).toBeDefined();
  });

  it('allows inserting summary into main chat upon completion', () => {
    const insertSpy = vi.spyOn(sideChat, 'insertConclusionIntoMainChat').mockImplementation(() => {});

    const child = spawnNestedSession(sessionId, 'Performance Profiler', 'Audit hot paths in WebSocket gateway');
    completeNestedSession(
      sessionId,
      child.id,
      'Identified buffer allocation bottleneck in frame serializer.',
      450,
      2
    );

    render(<NestedSessionsTracker sessionId={sessionId} />);

    expect(screen.getByText('Performance Profiler')).toBeDefined();
    expect(screen.getByText(/Identified buffer allocation bottleneck/)).toBeDefined();

    const insertButton = screen.getByText('Insert into Main Chat');
    fireEvent.click(insertButton);

    expect(insertSpy).toHaveBeenCalledTimes(1);
    expect(insertSpy.mock.calls[0]?.[0]).toContain('Specialized Analysis (Performance Profiler)');
    expect(insertSpy.mock.calls[0]?.[0]).toContain('buffer allocation bottleneck');

    insertSpy.mockRestore();
  });
});
