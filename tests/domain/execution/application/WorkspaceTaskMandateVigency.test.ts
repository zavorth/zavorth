import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  MANDATE_DEFAULT_DURATION_MS,
  MANDATE_MAX_DURATION_MS_BY_RISK,
  WorkspaceTaskMandateService,
} from '../../../../src/domain/execution/application/WorkspaceTaskMandateService.js';
import { WorkspaceResolver } from '../../../../src/domain/security/WorkspaceResolver';
import type { SecurityAuditLogger } from '../../../../src/domain/security/application/services/SecurityAuditLogger';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('WorkspaceTaskMandateService vigency (open-ended validity)', () => {
  const baseTimeMs = Date.parse('2026-10-15T12:00:00.000Z');
  let clockMs = baseTimeMs;
  let service: WorkspaceTaskMandateService;
  let auditEvents: Array<{ event: string; metadata?: Record<string, unknown> }>;
  let tempDir: string;

  beforeAll(() => {
    tempDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mandate-vigency-')));
    jest.spyOn(WorkspaceResolver, 'resolve').mockReturnValue(tempDir);
    jest.spyOn(WorkspaceResolver, 'ensurePathInsideWorkspace').mockImplementation((_root: string, dir: string) => dir);
  });

  afterAll(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch { /* intentionally empty */ }
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    clockMs = baseTimeMs;
    auditEvents = [];
    const auditLogger = {
      logWorkspaceEvent: (entry: { event: string; metadata?: Record<string, unknown> }) => {
        auditEvents.push(entry);
      },
    };
    service = new WorkspaceTaskMandateService(asPartial<SecurityAuditLogger>(auditLogger), () => clockMs);
  });

  function proposeAndApprove(overrides: Record<string, unknown> = {}) {
    const proposed = service.proposeMandate('ws-vigency', {
      description: 'Vigency test mandate',
      targetDirectories: [path.join(tempDir, 'src')],
      allowedOperations: ['command.run'],
      allowedBinaries: ['npm'],
      maxRiskLevel: 'MEDIUM',
      allowPackageInstall: false,
      allowNetwork: false,
      ...overrides,
    });
    const active = service.resolveMandate('ws-vigency', true);
    expect(active).not.toBeNull();
    return { proposed, active };
  }

  it('keeps the 30-minute default duration when no vigency is declared', () => {
    const { active } = proposeAndApprove();
    expect(active?.expiresAt).toBe(new Date(baseTimeMs + MANDATE_DEFAULT_DURATION_MS).toISOString());
    expect(active?.expiresAt).not.toBe('');
    expect(service.getActiveMandate('ws-vigency')?.mandateId).toBe(active?.mandateId);
  });

  it('honors a duration vigency below the per-risk cap', () => {
    const { active } = proposeAndApprove({ vigency: { kind: 'duration', ms: 5 * 60 * 1000 } });
    expect(active?.expiresAt).toBe(new Date(baseTimeMs + 5 * 60 * 1000).toISOString());
  });

  it('clamps a duration vigency down to the absorbed ApprovalLease risk ceiling', () => {
    const { active } = proposeAndApprove({ vigency: { kind: 'duration', ms: 6 * 60 * 60 * 1000 } });
    expect(MANDATE_MAX_DURATION_MS_BY_RISK.MEDIUM).toBe(2 * 60 * 60 * 1000);
    expect(active?.expiresAt).toBe(new Date(baseTimeMs + MANDATE_MAX_DURATION_MS_BY_RISK.MEDIUM).toISOString());
    const approvedEvent = auditEvents.find((e) => e.event === 'workspace_task_mandate_approved');
    expect(approvedEvent?.metadata?.durationClampedToCap).toBe(true);
    expect(approvedEvent?.metadata?.vigency).toEqual({ kind: 'duration' });
  });

  it('honors a future timestamp vigency and expires exactly at it', () => {
    const at = baseTimeMs + 90 * 60 * 1000;
    const { active } = proposeAndApprove({ vigency: { kind: 'timestamp', at } });
    expect(active?.expiresAt).toBe(new Date(at).toISOString());

    clockMs = at - 1;
    expect(service.getActiveMandate('ws-vigency')).not.toBeNull();
    clockMs = at + 1;
    expect(service.getActiveMandate('ws-vigency')).toBeNull();
  });

  it('fail-closed: refuses a past or non-finite timestamp vigency at proposal and activation', () => {
    expect(() =>
      service.proposeMandate('ws-vigency', {
        description: 'Born dead',
        targetDirectories: [path.join(tempDir, 'src')],
        allowedOperations: ['command.run'],
        allowedBinaries: ['npm'],
        maxRiskLevel: 'LOW',
        allowPackageInstall: false,
        allowNetwork: false,
        vigency: { kind: 'timestamp', at: baseTimeMs - 1000 },
      }),
    ).toThrow(/must lie in the future/);

    expect(() =>
      service.proposeMandate('ws-vigency', {
        description: 'Broken timestamp',
        targetDirectories: [path.join(tempDir, 'src')],
        allowedOperations: ['command.run'],
        allowedBinaries: ['npm'],
        maxRiskLevel: 'LOW',
        allowPackageInstall: false,
        allowNetwork: false,
        vigency: { kind: 'timestamp', at: Number.NaN },
      }),
    ).toThrow(/must be a finite epoch value/);

    // Activation guard: a timestamp still in the future at proposal time but
    // already in the past at approval time fails closed (no born-dead mandate).
    service.proposeMandate('ws-vigency', {
      description: 'Slipped deadline',
      targetDirectories: [path.join(tempDir, 'src')],
      allowedOperations: ['command.run'],
      allowedBinaries: ['npm'],
      maxRiskLevel: 'LOW',
      allowPackageInstall: false,
      allowNetwork: false,
      vigency: { kind: 'timestamp', at: baseTimeMs + 60 * 1000 },
    });
    clockMs = baseTimeMs + 120 * 1000;
    expect(() => service.resolveMandate('ws-vigency', true)).toThrow(/cannot be born dead|must lie in the future/);
  });

  it('until_revoked mandates stay active across time and die only on explicit revoke', () => {
    const { active } = proposeAndApprove({ vigency: { kind: 'until_revoked' } });
    expect(active?.expiresAt).toBe('');

    clockMs = baseTimeMs + 100 * 24 * 60 * 60 * 1000;
    expect(service.getActiveMandate('ws-vigency')?.mandateId).toBe(active?.mandateId);

    service.revokeMandate('ws-vigency');
    expect(service.getActiveMandate('ws-vigency')).toBeNull();
    const revokedEvent = auditEvents.find((e) => e.event === 'workspace_task_mandate_revoked');
    expect(revokedEvent).toBeDefined();
  });
});
