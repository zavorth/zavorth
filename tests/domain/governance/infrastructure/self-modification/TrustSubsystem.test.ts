import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SystemConfigTool } from '../../../../../src/domain/ecosystem/tools/SystemConfigTool';;
import { SubsystemRegistry } from '../../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry';
import { TrustSubsystem } from '../../../../../src/domain/governance/infrastructure/self-modification/TrustSubsystem';
import { GrantVaultSqliteStore } from '../../../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { TrustLedgerService } from '../../../../../src/domain/governance/infrastructure/trust/TrustLedgerService.js';
import { UnifiedApprovalHarnessService } from '../../../../../src/domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { SystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { handleControlWorkspaceTrustRoutes } from '../../../../../src/domain/governance/infrastructure/attestation/ZavorthControlWorkspaceTrustRoutes';

describe('TrustSubsystem and Agentic Trust Negotiation', () => {
  let tempDir: string;
  let dbPath: string;
  let lifecycleBus: SystemLifecycleBus;
  let grantStore: GrantVaultSqliteStore;
  let trustLedger: TrustLedgerService;
  let harness: UnifiedApprovalHarnessService;
  let registry: SubsystemRegistry;
  let tool: SystemConfigTool;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-trust-subsystem-test-'));
    dbPath = path.join(tempDir, 'vault.db');
    lifecycleBus = new SystemLifecycleBus();
    grantStore = new GrantVaultSqliteStore({ dbPath });
    trustLedger = new TrustLedgerService({ dbPath, lifecycleBus });
    harness = new UnifiedApprovalHarnessService({
      grantStore,
      trustLedger,
      lifecycleBus,
    });
    registry = new SubsystemRegistry();
    registry.register(
      new TrustSubsystem({
        grantStore,
        trustLedger,
        harness,
        lifecycleBus,
      }),
    );
    tool = new SystemConfigTool({
      registry,
      harness,
      lifecycleBus,
      approvalQueue: harness.getQueueService(),
      sessionId: 'test-session-1',
    });
  });

  afterEach(() => {
    try {
      grantStore.close();
      trustLedger.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  });

  it('lists and inspects the trust subsystem state and change schema via action=get', async () => {
    const listRes = JSON.parse(await tool.execute({ action: 'list' })) as {
      status: string;
      subsystems: Array<{ id: string; sensitivity: string }>;
    };
    expect(listRes.status).toBe('success');
    expect(listRes.subsystems.some((s) => s.id === 'trust')).toBe(true);

    const getRes = JSON.parse(await tool.execute({ action: 'get', subsystemId: 'trust' })) as {
      status: string;
      subsystemId: string;
      sensitivity: string;
      state: {
        activeGrantsCount: number;
        activeLeasesCount: number;
      };
      changeSchema: {
        properties: Record<string, unknown>;
      };
    };

    expect(getRes.status).toBe('success');
    expect(getRes.subsystemId).toBe('trust');
    expect(getRes.sensitivity).toBe('sensitive');
    expect(getRes.state.activeGrantsCount).toBe(0);
    expect(getRes.changeSchema.properties.operation).toBeDefined();
  });

  it('rejects trust grant proposal at the frontier if no evidence references are provided', async () => {
    const proposeRes = JSON.parse(
      await tool.execute({
        action: 'propose',
        subsystemId: 'trust',
        change: {
          operation: 'propose_grant',
          target: 'capability:cloud-deploy',
          scope: 'always',
          evidenceRefs: [], // Missing evidence
        },
        rationale: 'We want automatic deployment',
        expectedOutcome: 'Zero prompts on deploy',
      }),
    ) as {
      status: string;
      errors?: string[];
    };

    expect(proposeRes.status).toBe('invalid');
    expect(proposeRes.errors?.[0]).toContain('requires explicit evidence references');
  });

  it('successfully proposes, approves, and applies a trust grant, conceding it in the persistent cofre', async () => {
    const concededEvents: Array<{ grantId: string; namespace: string; scope: string }> = [];
    lifecycleBus.on('grant:conceded', (ev) => {
      concededEvents.push(ev);
    });

    const proposeRes = JSON.parse(
      await tool.execute({
        action: 'propose',
        subsystemId: 'trust',
        change: {
          operation: 'propose_grant',
          target: 'tool:network-sync',
          namespace: 'network:sync',
          scope: 'duration',
          durationMinutes: 60,
          evidenceRefs: ['rcpt-proven-1', 'rcpt-proven-2', 'rcpt-proven-3'],
        },
        rationale: 'Validated with 3 clean operational receipts in test harness',
        expectedOutcome: 'Allows network sync operations for 60 minutes without interruptions',
      }),
    ) as {
      status: string;
      approvalId: string;
      semanticDiff: {
        modifiedKeys: string[];
      };
    };

    expect(proposeRes.status).toBe('pending');
    expect(proposeRes.approvalId).toBeDefined();
    expect(proposeRes.semanticDiff.modifiedKeys).toContain('operation');

    // Simulate operator approval in the unified harness
    harness.advanceApproval({
      approvalId: proposeRes.approvalId,
      choice: 'allow',
      scope: 'once',
      resolvedBy: 'operator-lead',
    });

    // Apply the approved proposal
    const applyRes = JSON.parse(
      await tool.execute({
        action: 'apply',
        approvalId: proposeRes.approvalId,
      }),
    ) as {
      status: string;
      result: {
        applied: boolean;
        grantId: string;
        namespace: string;
      };
    };

    expect(applyRes.status).toBe('success');
    expect(applyRes.result.applied).toBe(true);
    expect(applyRes.result.namespace).toBe('network:sync');

    // Verify persisted in SQLite cofre
    const activeGrant = grantStore.findActiveGrant({ actionName: 'network:sync' });
    expect(activeGrant).not.toBeNull();
    expect(activeGrant?.grantId).toBe(applyRes.result.grantId);
    expect(activeGrant?.metadata).toEqual(
      expect.objectContaining({
        evidenceRefs: ['rcpt-proven-1', 'rcpt-proven-2', 'rcpt-proven-3'],
        negotiatedVia: 'SystemConfigTool',
      }),
    );

    // Verify lifecycle bus event was published
    expect(concededEvents).toHaveLength(1);
    expect(concededEvents[0].grantId).toBe(applyRes.result.grantId);
  });

  it('executes cascading namespace revocation via trust subsystem and emits grant:revoked', async () => {
    // Manually plant two grants in trust:api
    const g1 = grantStore.saveGrant({
      actionName: 'trust:api:read',
      namespace: 'trust:api',
      scope: 'always',
      grantedBy: 'test',
    });
    const g2 = grantStore.saveGrant({
      actionName: 'trust:api:write',
      namespace: 'trust:api',
      scope: 'always',
      grantedBy: 'test',
    });

    expect(grantStore.listActiveGrants()).toHaveLength(2);

    const proposeRevoke = JSON.parse(
      await tool.execute({
        action: 'propose',
        subsystemId: 'trust',
        change: {
          operation: 'revoke_namespace',
          namespace: 'trust:api:*',
        },
        rationale: 'Security containment: revoke all trust:api grants',
        expectedOutcome: 'Immediate invalidation of all API grants',
      }),
    ) as {
      status: string;
      approvalId: string;
    };

    harness.advanceApproval({
      approvalId: proposeRevoke.approvalId,
      choice: 'allow',
      scope: 'once',
      resolvedBy: 'security-officer',
    });

    const applyRevoke = JSON.parse(
      await tool.execute({
        action: 'apply',
        approvalId: proposeRevoke.approvalId,
      }),
    ) as {
      status: string;
      result: {
        applied: boolean;
        totalRevoked: number;
      };
    };

    expect(applyRevoke.status).toBe('success');
    expect(applyRevoke.result.totalRevoked).toBe(2);
    expect(grantStore.listActiveGrants()).toHaveLength(0);
  });

  it('governs posture changes through auditable proposals via update_posture', async () => {
    const proposePosture = JSON.parse(
      await tool.execute({
        action: 'propose',
        subsystemId: 'trust',
        change: {
          operation: 'update_posture',
          profileId: 'advanced',
          autonomyLevel: 'autonomous',
        },
        rationale: 'Elevating autonomy for scheduled night runs',
        expectedOutcome: 'Reduced interactive approval prompts for safe tasks',
      }),
    ) as {
      status: string;
      approvalId: string;
    };

    expect(proposePosture.status).toBe('pending');
    expect(proposePosture.approvalId).toBeDefined();

    harness.advanceApproval({
      approvalId: proposePosture.approvalId,
      choice: 'allow',
      scope: 'once',
      resolvedBy: 'system-owner',
    });

    const applyPosture = JSON.parse(
      await tool.execute({
        action: 'apply',
        approvalId: proposePosture.approvalId,
      }),
    ) as {
      status: string;
      result: {
        applied: boolean;
        profileId: string;
        autonomyLevel: string;
      };
    };

    expect(applyPosture.status).toBe('success');
    expect(applyPosture.result.applied).toBe(true);
    expect(applyPosture.result.profileId).toBe('advanced');
    expect(applyPosture.result.autonomyLevel).toBe('autonomous');
  });

  it('exposes live trust table in Zavorth Control showcase and supports 1-click cascade revocation', async () => {
    // Save a grant and lease to verify showcase presentation
    grantStore.saveGrant({
      actionName: 'trust:live:tool',
      namespace: 'trust:live',
      scope: 'always',
      grantedBy: 'showcase-tester',
    });

    GrantVaultSqliteStore.setDefaultStore(grantStore);
    TrustLedgerService.setDefaultService(trustLedger);

    const writtenResponses: Array<{ status: number; body: unknown }> = [];
    const mockDeps = {
      writeJson: (_res: unknown, body: unknown, status?: number) => {
        writtenResponses.push({ status: status || 200, body });
      },
      readJsonBody: async () => ({
        namespacePattern: 'trust:*',
        reason: '1-click cascade revocation from UI',
      }),
    };

    // Test GET /api/v2/trust/showcase
    const showcaseHandled = await handleControlWorkspaceTrustRoutes(
      {
        req: { method: 'GET' } as never,
        res: {} as never,
        url: new URL('http://localhost/api/v2/trust/showcase'),
        pathname: '/api/v2/trust/showcase',
        deps: mockDeps as never,
      },
      { validateWorkspaceSession: () => true },
    );

    expect(showcaseHandled).toBe(true);
    expect(writtenResponses).toHaveLength(1);
    const showcaseData = writtenResponses[0].body as {
      ok: boolean;
      data: {
        grants: Array<{ actionName: string }>;
        reputations: unknown[];
      };
    };
    expect(showcaseData.ok).toBe(true);
    expect(showcaseData.data.grants.some((g) => g.actionName === 'trust:live:tool')).toBe(true);

    // Test POST /api/v2/trust/revoke-all (1-click cascade revocation)
    const revokeHandled = await handleControlWorkspaceTrustRoutes(
      {
        req: { method: 'POST' } as never,
        res: {} as never,
        url: new URL('http://localhost/api/v2/trust/revoke-all'),
        pathname: '/api/v2/trust/revoke-all',
        deps: mockDeps as never,
      },
      { validateWorkspaceSession: () => true },
    );

    expect(revokeHandled).toBe(true);
    expect(writtenResponses).toHaveLength(2);
    const revokeData = writtenResponses[1].body as {
      ok: boolean;
      data: {
        totalRevoked: number;
        pattern: string;
      };
    };
    expect(revokeData.ok).toBe(true);
    expect(revokeData.data.totalRevoked).toBe(1);
    expect(grantStore.listActiveGrants()).toHaveLength(0);
  });
});
