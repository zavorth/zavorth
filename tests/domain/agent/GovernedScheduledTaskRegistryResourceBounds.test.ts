import { ZavorthGovernedScheduledTaskRegistryService } from '../../../src/domain/execution/infrastructure/scheduler/tasks/ZavorthGovernedScheduledTaskRegistryService.js';
import {
  resetApprovalSigningKeyCacheForTests,
} from '../../../src/domain/security/ApprovalSigningKeyService';

describe('ZavorthGovernedScheduledTaskRegistryService resource bounds emission', () => {
  const originalKey = process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY;

  beforeEach(() => {
    process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY = 's'.repeat(64);
    resetApprovalSigningKeyCacheForTests();
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY;
    } else {
      process.env.ZAVORTH_TOOL_APPROVAL_SIGNING_KEY = originalKey;
    }
    resetApprovalSigningKeyCacheForTests();
  });

  const service = new ZavorthGovernedScheduledTaskRegistryService({
    now: () => new Date('2026-10-15T12:00:00.000Z'),
    cwd: () => 'C:/workspace/zavorth-core/Zavorth',
  });

  it('emits a single envelope with signed resource bounds derived from the scope', () => {
    const snapshot = service.buildSnapshot({
      intent: 'Send the operational workspace summary',
      schedule: 'every 15m',
      surface: 'telegram',
      allowedTools: ['read_file'],
      approval: {
        ownerConfirmed: true,
        approvalId: 'approval-123',
        approvedBy: 'owner',
      },
    });

    expect(snapshot.status).toBe('active');
    const bounds = snapshot.approvalEnvelope?.resourceBounds;
    expect(bounds).toBeDefined();
    expect(bounds?.allowedDirectoryGlobs).toEqual(['C:/workspace/zavorth-core/Zavorth/**']);
    // Capability tags derived from the scope, never literal tool names.
    expect(bounds?.allowedCapabilityTags).not.toContain('read_file');
    expect(bounds?.allowedCapabilityTags.length).toBeGreaterThan(0);
    expect(bounds?.callCap).toBe(snapshot.budget.maxToolCalls);
    expect(bounds?.vigency).toEqual({ kind: 'duration', ms: 7 * 24 * 60 * 60 * 1000 });
    expect(snapshot.approvalVerification.ok).toBe(true);
  });

  it('connects the batch envelope producer with verified bounds over the plan', () => {
    const snapshot = service.buildSnapshot({
      intent: 'Send the operational workspace summary',
      schedule: 'every 15m',
      allowedTools: ['read_file', 'web_search'],
      approval: {
        ownerConfirmed: true,
        approvalId: 'approval-123',
        approvedBy: 'owner',
      },
    });

    expect(snapshot.batchApprovalEnvelope).not.toBeNull();
    expect(snapshot.batchApprovalVerification).toEqual({ ok: true, reason: 'batch-approval-verified' });
    expect(snapshot.summary.batchApprovalVerified).toBe(true);
    expect(snapshot.batchApprovalEnvelope?.allowedToolNames).toEqual(['read_file', 'web_search']);
    const bounds = snapshot.batchApprovalEnvelope?.resourceBounds;
    expect(bounds?.allowedDirectoryGlobs).toEqual(['C:/workspace/zavorth-core/Zavorth/**']);
    expect(bounds?.callCap).toBe(snapshot.budget.maxToolCalls);
    // Capability tags derived from the allowed tools' security definitions.
    expect(bounds?.allowedCapabilityTags).toEqual(expect.arrayContaining(['filesystem', 'network', 'local-observation']));
  });

  it('keeps the single envelope verifiable on round-trip input', () => {
    const original = service.buildSnapshot({
      schedule: 'daily 09:00',
      allowedTools: ['read_file'],
      approval: {
        ownerConfirmed: true,
        approvalId: 'approval-123',
      },
    });
    expect(original.status).toBe('active');

    const roundTrip = service.buildSnapshot({
      schedule: 'daily 09:00',
      allowedTools: ['read_file'],
      approval: {
        envelope: original.approvalEnvelope,
      },
    });
    expect(roundTrip.status).toBe('active');
    expect(roundTrip.approvalVerification.ok).toBe(true);
    expect(roundTrip.approvalEnvelope?.resourceBounds).toEqual(original.approvalEnvelope?.resourceBounds);
  });

  it('honors an explicit timestamp vigency from the Phase 1 mandate value object', () => {
    const snapshot = service.buildSnapshot({
      schedule: 'every 15m',
      allowedTools: ['read_file'],
      approval: {
        ownerConfirmed: true,
        approvalId: 'approval-123',
        vigency: { kind: 'timestamp', at: Date.parse('2026-10-15T18:00:00.000Z') },
      },
    });
    expect(snapshot.approvalEnvelope?.expiresAt).toBe('2026-10-15T18:00:00.000Z');
    expect(snapshot.approvalEnvelope?.resourceBounds?.vigency).toEqual({
      kind: 'timestamp',
      at: Date.parse('2026-10-15T18:00:00.000Z'),
    });
  });

  it('fails closed on a malformed explicit vigency instead of downgrading it', () => {
    const snapshot = service.buildSnapshot({
      schedule: 'every 15m',
      approval: {
        ownerConfirmed: true,
        approvalId: 'approval-123',
        vigency: { kind: 'forever-until-the-heat-death' },
      },
    } as unknown as Parameters<typeof service.buildSnapshot>[0]);
    expect(snapshot.approvalEnvelope).toBeNull();
    expect(snapshot.status).toBe('needs_reapproval');
    expect(snapshot.summary.batchApprovalVerified).toBe(false);
  });

  it('does not emit a batch envelope without owner approval or allowed tools', () => {
    const noApproval = service.buildSnapshot({ schedule: 'every 15m' });
    expect(noApproval.batchApprovalEnvelope).toBeNull();
    expect(noApproval.batchApprovalVerification.ok).toBe(false);
    expect(noApproval.batchApprovalVerification.reason).toBe('missing-approval-envelope');

    const noTools = service.buildSnapshot({
      schedule: 'every 15m',
      approval: { ownerConfirmed: true, approvalId: 'approval-123' },
    });
    expect(noTools.batchApprovalEnvelope).toBeNull();
    expect(noTools.batchApprovalVerification.reason).toBe('batch-plan-empty');
  });

  it('fails closed when the approved plan does not fit the signed call cap', () => {
    const snapshot = service.buildSnapshot({
      schedule: 'every 15m',
      allowedTools: ['read_file', 'web_search', 'list_dir', 'memory_get'],
      budget: { maxToolCalls: 2 },
      approval: { ownerConfirmed: true, approvalId: 'approval-123' },
    });
    expect(snapshot.batchApprovalEnvelope).not.toBeNull();
    expect(snapshot.batchApprovalVerification).toEqual({ ok: false, reason: 'batch-call-cap-exceeded' });
    expect(snapshot.summary.batchApprovalVerified).toBe(false);
  });
});
