import { AgentContextTaintTracker } from '../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import { ContainedSessionRegistry } from '../../../../src/domain/security/sentinel/ContainedSessionRegistry.js';
import { ScopedContainmentService } from '../../../../src/domain/security/sentinel/ScopedContainmentService.js';
import { WorkspaceTaskMandateService } from '../../../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import { globalContainedSessionRegistry } from '../../../../src/domain/security/sentinel/ContainedSessionRegistry.js';

describe('ScopedContainmentService (surgical quarantine)', () => {
  function buildService() {
    const revoked: string[] = [];
    const ledgerEvents: unknown[] = [];
    const service = new ScopedContainmentService({
      tracker: new AgentContextTaintTracker(),
      mandateRevoker: { revokeMandate: (workspaceId: string) => { revoked.push(workspaceId); } },
      containment: new ContainedSessionRegistry(() => 1_000),
      ledger: { append: (input: never) => { ledgerEvents.push(input); return { id: `proof-${ledgerEvents.length}` }; } },
      now: () => new Date('2026-10-16T12:00:00.000Z'),
    });
    return { service, revoked, ledgerEvents };
  }

  it('quarantines only the affected chain: workspace A revoked, workspace B untouched', () => {
    const { service, revoked, ledgerEvents } = buildService();
    const outcome = service.contain({
      sessionId: 'session-a',
      workspaceId: 'ws-a',
      level: 'contained',
      reason: 'suspicious ingestion',
      source: 'channel_message',
      origin: 'qa',
    });
    expect(outcome.contained).toBe(true);
    expect(revoked).toEqual(['ws-a']);
    expect(service.isRestricted({ sessionId: 'session-a', workspaceId: 'ws-a' })).toBe(true);
    expect(service.isRestricted({ sessionId: 'session-b', workspaceId: 'ws-b' })).toBe(false);
    expect(ledgerEvents).toHaveLength(1);
  });

  it('refuses unscoped quarantine (fail-closed without a workspace)', () => {
    const { service, revoked } = buildService();
    const outcome = service.contain({
      sessionId: 'session-x',
      workspaceId: '   ',
      level: 'contained',
      reason: 'suspicious ingestion',
      source: 'email',
      origin: 'qa',
    });
    expect(outcome.contained).toBe(false);
    expect(revoked).toHaveLength(0);
  });

  it('releases a chain back to clean operation', () => {
    const { service } = buildService();
    service.contain({
      sessionId: 'session-a',
      workspaceId: 'ws-a',
      level: 'degraded',
      reason: 'light suspicion',
      source: 'browser',
      origin: 'qa',
    });
    expect(service.isRestricted({ workspaceId: 'ws-a' })).toBe(true);
    expect(service.release({ workspaceId: 'ws-a', releasedBy: 'operator-1' })).toBe(1);
    expect(service.isRestricted({ workspaceId: 'ws-a' })).toBe(false);
  });

  it('degraded workspaces lose mandate auto-approval until human re-proof', () => {
    const workspaceId = 'ws-contained-qa';
    globalContainedSessionRegistry.contain({
      sessionId: 'session-qa',
      workspaceId,
      level: 'degraded',
      reason: 'qa suspicion',
    });
    try {
      const verdict = WorkspaceTaskMandateService.getInstance().checkCommandApproval(
        workspaceId,
        'C:/ws',
        'git status',
        'C:/ws',
        'LOW',
      );
      expect(verdict.allowed).toBe(false);
      expect(verdict.reason).toContain('contained');
      expect(verdict.blockFallback).toBe(true);
    } finally {
      globalContainedSessionRegistry.release({ workspaceId, releasedBy: 'qa' });
    }
    const clean = WorkspaceTaskMandateService.getInstance().checkCommandApproval(
      'ws-never-contained-qa',
      'C:/ws',
      'git status',
      'C:/ws',
      'LOW',
    );
    expect(clean.reason).toBe('No active mandate');
  });
});
