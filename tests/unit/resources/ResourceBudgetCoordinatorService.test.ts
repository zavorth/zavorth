import { ResourceBudgetCoordinatorService } from '../../../src/application/resources/ResourceBudgetCoordinatorService.js';
import { createResourceBudgetCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/ResourceBudgetCommandDescriptor.js';
import { GrantVaultSqliteStore } from '../../../src/domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { RiskBudgetService } from '../../../src/domain/governance/infrastructure/budget/RiskBudgetService.js';
import { SessionApprovalLeaseCoordinator } from '../../../src/application/governance/SessionApprovalLeaseCoordinator.js';

describe('ResourceBudgetCoordinatorService', () => {
  let grantStore: GrantVaultSqliteStore;
  let leaseCoordinator: SessionApprovalLeaseCoordinator;
  let riskBudget: RiskBudgetService;
  let coordinator: ResourceBudgetCoordinatorService;

  beforeEach(() => {
    grantStore = new GrantVaultSqliteStore({ dbPath: ':memory:' });
    leaseCoordinator = new SessionApprovalLeaseCoordinator(
      { logApprovalLeaseEvent: () => {} },
      grantStore,
    );
    riskBudget = new RiskBudgetService({
      stateFile: `:memory:`,
      now: () => new Date('2026-09-26T12:00:00Z'),
    });
    coordinator = new ResourceBudgetCoordinatorService({
      grantStore,
      leaseCoordinator,
      riskBudgetService: riskBudget,
    });
  });

  it('should evaluate resource access allowing safe operations under balanced posture', () => {
    const decision = coordinator.evaluateResourceAccess({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolName: 'read_file',
      riskLevel: 'safe',
      posture: 'balanced',
    });

    expect(decision.allowed).toBe(true);
    expect(decision.requiresApproval).toBe(false);
    expect(decision.receiptId).toBeDefined();
  });

  it('should grant conversational leases with TTL without requiring a PIN', () => {
    const lease = coordinator.grantConversationalLease({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolName: 'execute_shell',
      durationMinutes: 45,
      reason: 'Focus mode build execution',
      riskClass: 'medium',
    });

    expect(lease.leaseId).toBeDefined();
    expect(lease.toolQualifiedName).toBe('execute_shell');
    expect(lease.durationMs).toBe(45 * 60 * 1000);

    const evaluated = coordinator.evaluateResourceAccess({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolName: 'execute_shell',
      riskLevel: 'medium',
      posture: 'cautious',
    });

    expect(evaluated.allowed).toBe(true);
    expect(evaluated.activeLease).toBeDefined();
    expect(evaluated.activeLease?.leaseId).toBe(lease.leaseId);
  });

  it('should support batch approval returning a consolidated single batch receipt', () => {
    const batch = coordinator.batchApprove({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      actions: [
        { toolName: 'build_project', riskLevel: 'low' },
        { toolName: 'deploy_staging', riskLevel: 'medium' },
      ],
      durationMinutes: 60,
      reason: 'Staging deployment pipeline',
    });

    expect(batch.batchApprovalId).toBeDefined();
    expect(batch.approvedActionsCount).toBe(2);
    expect(batch.leaseIds.length).toBe(2);
    expect(batch.receiptId).toContain('receipt-batch-');
  });

  it('should report zero active leases in the unified overview for an empty vault', () => {
    const overview = coordinator.getUnifiedOverview();

    expect(overview.activeLeasesCount).toBe(0);
  });

  it('should reflect leases granted through the coordinator in the unified overview', () => {
    coordinator.grantConversationalLease({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolName: 'execute_shell',
      durationMinutes: 45,
      reason: 'Focus mode build execution',
      riskClass: 'medium',
    });
    expect(coordinator.getUnifiedOverview().activeLeasesCount).toBe(1);

    coordinator.grantConversationalLease({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolName: 'build_project',
      durationMinutes: 30,
      reason: 'Pipeline build window',
      riskClass: 'low',
    });
    expect(coordinator.getUnifiedOverview().activeLeasesCount).toBe(2);
  });

  it('should not count expired or revoked leases in the unified overview', () => {
    leaseCoordinator.grantSessionLease({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolQualifiedName: 'execute_shell',
      durationMinutes: 30,
      reason: 'Expired lease must not count',
      riskClass: 'low',
      currentTimeIso: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    });
    expect(coordinator.getUnifiedOverview().activeLeasesCount).toBe(0);

    const active = leaseCoordinator.grantSessionLease({
      subjectId: 'user_1',
      workspaceId: 'ws_1',
      toolQualifiedName: 'deploy_staging',
      durationMinutes: 30,
      reason: 'Temporary deploy window',
      riskClass: 'medium',
    });
    expect(coordinator.getUnifiedOverview().activeLeasesCount).toBe(1);

    leaseCoordinator.revokeLease(active.leaseId, 'Deploy window closed');
    expect(coordinator.getUnifiedOverview().activeLeasesCount).toBe(0);
  });

  it('should execute command descriptor for overview and conversational mode changes', async () => {
    const descriptor = createResourceBudgetCommandDescriptor(coordinator);

    const overviewRes = await descriptor.execute({ action: 'overview' });
    expect(overviewRes.success).toBe(true);
    expect(overviewRes.formattedOutput).toContain('Posture & Budget Overview');

    const modeRes = await descriptor.execute({ action: 'set_mode', mode: 'autopilot' });
    expect(modeRes.success).toBe(true);
    expect(coordinator.getUnifiedOverview().mode).toBe('autopilot');
  });
});
