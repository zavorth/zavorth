import { beforeEach, describe, expect, it } from 'vitest';

import {
  $nestedSessionsByParent,
  cancelNestedSession,
  clearNestedSessions,
  completeNestedSession,
  formatNestedSessionSummary,
  getNestedSessionsForParent,
  spawnNestedSession,
} from './nested-sessions';
import { $subagentsBySession } from './subagents';

describe('nested-sessions store', () => {
  beforeEach(() => {
    $nestedSessionsByParent.set({});
    $subagentsBySession.set({});
  });

  it('spawns a child nested session and syncs to subagentsBySession', () => {
    const parentSid = 'session_parent_123';
    const child = spawnNestedSession(parentSid, 'Security Auditor', 'Scan dependencies for CVE vulnerabilities');

    expect(child.id).toContain('nested_security_auditor');
    expect(child.parentSessionId).toBe(parentSid);
    expect(child.status).toBe('running');

    const sessions = getNestedSessionsForParent(parentSid);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.specialistRole).toBe('Security Auditor');

    const subagents = $subagentsBySession.get()[parentSid];
    expect(subagents).toHaveLength(1);
    expect(subagents?.[0]?.goal).toContain('[Security Auditor]');
  });

  it('completes nested session with summary and metric data', () => {
    const parentSid = 'session_parent_123';
    const child = spawnNestedSession(parentSid, 'Code Reviewer', 'Review pull request #42');

    const completed = completeNestedSession(
      parentSid,
      child.id,
      'No critical flaws found. All invariant contracts respected.',
      1420,
      4
    );

    expect(completed).toBe(true);

    const sessions = getNestedSessionsForParent(parentSid);
    expect(sessions[0]?.status).toBe('completed');
    expect(sessions[0]?.summary).toBe('No critical flaws found. All invariant contracts respected.');
    expect(sessions[0]?.tokensUsed).toBe(1420);
    expect(sessions[0]?.toolCallsCount).toBe(4);

    const subagents = $subagentsBySession.get()[parentSid];
    expect(subagents?.[0]?.status).toBe('completed');
  });

  it('cancels nested session gracefully', () => {
    const parentSid = 'session_parent_123';
    const child = spawnNestedSession(parentSid, 'Load Tester', 'Benchmark websocket ingress');

    const cancelled = cancelNestedSession(parentSid, child.id);
    expect(cancelled).toBe(true);

    const sessions = getNestedSessionsForParent(parentSid);
    expect(sessions[0]?.status).toBe('interrupted');
  });

  it('formats clean markdown block for inserting into main chat', () => {
    const session = {
      id: 'nested_test',
      parentSessionId: 'parent_1',
      childSessionId: 'child_1',
      specialistRole: 'Architect',
      goal: 'Evaluate event-driven pub/sub design',
      status: 'completed' as const,
      startedAt: Date.now() - 5000,
      completedAt: Date.now(),
      summary: 'Recommending Nanostores for reactive client state and SQLite for durable events.',
      tokensUsed: 800,
      toolCallsCount: 2,
    };

    const formatted = formatNestedSessionSummary(session);
    expect(formatted).toContain('Specialized Analysis (Architect)');
    expect(formatted).toContain('Recommending Nanostores');
  });

  it('clears all nested sessions for a parent', () => {
    const parentSid = 'session_parent_999';
    spawnNestedSession(parentSid, 'Worker 1', 'Subtask A');
    spawnNestedSession(parentSid, 'Worker 2', 'Subtask B');

    expect(getNestedSessionsForParent(parentSid)).toHaveLength(2);
    clearNestedSessions(parentSid);
    expect(getNestedSessionsForParent(parentSid)).toHaveLength(0);
  });
});
