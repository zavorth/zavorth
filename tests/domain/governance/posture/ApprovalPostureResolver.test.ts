import { ApprovalPostureResolver } from '../../../../src/domain/governance/posture/ApprovalPostureResolver.js';
import {
  ALWAYS_BLOCKED_TOOL_IDENTIFIERS,
  type ApprovalPostureActiveLease,
  type ApprovalPostureEvaluationInput,
  type ApprovalPostureProfilePolicy,
} from '../../../../src/domain/governance/posture/ApprovalPostureContract.js';

describe('ApprovalPostureResolver (DDD Domain Service)', () => {
  const baseTime = '2026-09-12T10:00:00.000Z';

  describe('Rule 1: Inviolable ALWAYS_BLOCKED invariant', () => {
    it('blocks critical-risk tools unconditionally', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'any_tool',
        riskLevel: 'critical',
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('blocked');
      expect(result.source).toBe('always_blocked');
      expect(result.riskLevel).toBe('critical');
    });

    it('blocks all tools in ALWAYS_BLOCKED_TOOL_IDENTIFIERS regardless of active lease or elevated autonomy', () => {
      const activeLease: ApprovalPostureActiveLease = {
        leaseId: 'lease-admin-super',
        subjectId: 'user-root',
        workspaceId: 'workspace-main',
        toolQualifiedName: '*',
        durationMs: 3600000,
        expiresAt: '2026-09-12T12:00:00.000Z',
      };

      for (const tool of ALWAYS_BLOCKED_TOOL_IDENTIFIERS) {
        const result = ApprovalPostureResolver.resolve({
          toolName: tool,
          activeLease,
          autonomyLevel: 'owner',
          riskBudgetMode: 'autopilot',
          profile: {
            profileId: 'power',
            approvalMode: 'minimal',
            allowedCapabilities: ['*'],
          },
          currentTimeIso: baseTime,
        });

        expect(result.decision).toBe('blocked');
        expect(result.source).toBe('always_blocked');
      }
    });

    it('blocks tools matching always-blocked pattern (e.g. host.destroy)', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'host.destroy.all',
        autonomyLevel: 'owner',
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('blocked');
      expect(result.source).toBe('always_blocked');
    });

    it('blocks tools explicitly denied in active profile', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'forbidden_script',
        profile: {
          profileId: 'restricted',
          deniedCapabilities: ['forbidden_script'],
        },
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('blocked');
      expect(result.source).toBe('always_blocked');
      expect(result.reason).toContain('explicitly denied by active profile');
    });
  });

  describe('Rule 2: Active User Leases', () => {
    it('allows tools covered by a valid, unexpired user lease', () => {
      const activeLease: ApprovalPostureActiveLease = {
        leaseId: 'lease-session-123',
        subjectId: 'user-ermys',
        workspaceId: 'workspace-1',
        toolQualifiedName: 'workspace.write',
        durationMs: 1800000,
        expiresAt: '2026-09-12T10:30:00.000Z',
      };

      const result = ApprovalPostureResolver.resolve({
        toolName: 'workspace.write',
        riskLevel: 'medium',
        activeLease,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('allow');
      expect(result.source).toBe('user_lease');
      expect(result.lease).toEqual({
        leaseId: 'lease-session-123',
        durationMs: 1800000,
        expiresAt: '2026-09-12T10:30:00.000Z',
      });
    });

    it('ignores expired leases and falls back to profile/default policy', () => {
      const expiredLease: ApprovalPostureActiveLease = {
        leaseId: 'lease-old',
        subjectId: 'user-ermys',
        workspaceId: 'workspace-1',
        toolQualifiedName: 'workspace.write',
        durationMs: 1800000,
        expiresAt: '2026-09-12T09:59:59.000Z', // in the past relative to baseTime
      };

      const result = ApprovalPostureResolver.resolve({
        toolName: 'workspace.write',
        riskLevel: 'medium',
        activeLease: expiredLease,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).not.toBe('user_lease');
    });

    it('ignores revoked leases', () => {
      const revokedLease: ApprovalPostureActiveLease = {
        leaseId: 'lease-revoked',
        subjectId: 'user-ermys',
        workspaceId: 'workspace-1',
        toolQualifiedName: 'workspace.write',
        durationMs: 1800000,
        expiresAt: '2026-09-12T11:00:00.000Z',
        revokedAt: '2026-09-12T09:50:00.000Z',
      };

      const result = ApprovalPostureResolver.resolve({
        toolName: 'workspace.write',
        riskLevel: 'medium',
        activeLease: revokedLease,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
    });
  });

  describe('Rule 3: Risk Budget Autopilot Mode', () => {
    it('automatically allows low-risk tools when in autopilot mode', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'web_search',
        riskLevel: 'low',
        riskBudgetMode: 'autopilot',
        riskBudgetFrozen: false,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('allow');
      expect(result.source).toBe('autopilot');
    });

    it('requires approval for danger tools even when in autopilot mode', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'delete_file',
        riskLevel: 'high',
        riskBudgetMode: 'autopilot',
        riskBudgetFrozen: false,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
    });

    it('does not auto-allow if risk budget is frozen', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'web_search',
        riskLevel: 'low',
        riskBudgetMode: 'autopilot',
        riskBudgetFrozen: true,
        currentTimeIso: baseTime,
      });

      expect(result.source).not.toBe('autopilot');
    });
  });

  describe('Rule 4: Active Profile Policy Resolution', () => {
    const personalProfile: ApprovalPostureProfilePolicy = {
      profileId: 'personal',
      approvalMode: 'minimal',
      allowedCapabilities: ['read_file', 'list_directory', 'get_datetime'],
      requireApprovalCapabilities: ['workspace.write', 'shell.exec'],
    };

    it('allows tools in profile allow-list without prompting', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'read_file',
        riskLevel: 'safe',
        profile: personalProfile,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('allow');
      expect(result.source).toBe('profile_allow');
    });

    it('requires approval for tools in profile requireApprovalCapabilities', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'shell.exec',
        riskLevel: 'high',
        profile: personalProfile,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).toBe('profile_allow');
    });

    it('resolves wildcard capability patterns (e.g. workspace.*)', () => {
      const devProfile: ApprovalPostureProfilePolicy = {
        profileId: 'developer',
        approvalMode: 'risk-based',
        allowedCapabilities: ['workspace.*'],
      };

      const result = ApprovalPostureResolver.resolve({
        toolName: 'workspace.diff',
        riskLevel: 'low',
        profile: devProfile,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('allow');
      expect(result.source).toBe('profile_allow');
    });
  });

  describe('Rule 5: Autonomy Slider Adjustment', () => {
    it('narrows allow set when conservative slider is selected', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'network_fetch',
        riskLevel: 'medium',
        autonomyLevel: 'conservative',
        profile: {
          profileId: 'developer',
          approvalMode: 'minimal',
          allowedCapabilities: ['network_fetch'],
        },
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).toBe('autonomy_slider');
    });

    it('permits safe diagnostic tools when advanced slider is selected', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'get_status',
        riskLevel: 'safe',
        profile: {
          profileId: 'strict',
          approvalMode: 'always',
        },
        autonomyLevel: 'advanced',
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('allow');
      expect(result.source).toBe('autonomy_slider');
    });
  });

  describe('Rule 6: Agentic Delegation Lineage Attenuation', () => {
    it('degrades an out-of-subset capability to requires_approval with a delegation card (no dry veto)', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'file.write',
        riskLevel: 'high',
        agentLineage: [
          { agentId: 'main', attenuatedCapabilities: ['*'] },
          { agentId: 'subagent:researcher', attenuatedCapabilities: ['read_file', 'list_directory'] },
        ],
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).toBe('delegation_lineage');
      expect(result.reason).toContain('exceeds the attenuated mandate');
      expect(result.delegationCard).toEqual({
        childAgentId: 'subagent:researcher',
        parentAgentId: 'main',
        requestedCapability: 'file.write',
        reason: 'attenuation_exceeded',
      });
    });

    it('fail-closed: an amplified lineage (child wider than parent) never yields allow', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'read_file',
        riskLevel: 'safe',
        profile: {
          profileId: 'developer',
          approvalMode: 'minimal',
          allowedCapabilities: ['*'],
        },
        agentLineage: [
          { agentId: 'main', attenuatedCapabilities: ['read_file'] },
          { agentId: 'subagent:coder', attenuatedCapabilities: ['read_file', 'shell.exec'] },
        ],
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).toBe('delegation_lineage');
      expect(result.delegationCard?.reason).toBe('lineage_amplified');
      expect(result.delegationCard?.childAgentId).toBe('subagent:coder');
      expect(result.delegationCard?.parentAgentId).toBe('main');
    });

    it('keeps capabilities inside the attenuated leaf subset governed only by the other rules', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'read_file',
        riskLevel: 'safe',
        profile: {
          profileId: 'developer',
          approvalMode: 'minimal',
          allowedCapabilities: ['read_file'],
        },
        agentLineage: [
          { agentId: 'main', attenuatedCapabilities: ['*'] },
          { agentId: 'subagent:researcher', attenuatedCapabilities: ['read_file', 'list_directory'] },
        ],
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('allow');
      expect(result.source).toBe('profile_allow');
      expect(result.delegationCard).toBeNull();
    });

    it('requires approval for external-agent mutations outside the attenuated subset even if profile allows', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'workspace.edit',
        riskLevel: 'medium',
        agentLineage: [
          { agentId: 'operator', attenuatedCapabilities: ['*'] },
          { agentId: 'external:harness', attenuatedCapabilities: ['workspace.read'] },
        ],
        profile: {
          profileId: 'developer',
          approvalMode: 'minimal',
          allowedCapabilities: ['workspace.edit'],
        },
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).toBe('delegation_lineage');
      expect(result.delegationCard?.requestedCapability).toBe('workspace.edit');
    });
  });

  describe('Rule 7: Effort Cost Degradation', () => {
    it('degrades allow to requires_approval when estimated cost exceeds ceiling', () => {
      const result = ApprovalPostureResolver.resolve({
        toolName: 'heavy_dataset_process',
        riskLevel: 'safe',
        profile: {
          profileId: 'developer',
          approvalMode: 'minimal',
          allowedCapabilities: ['heavy_dataset_process'],
        },
        estimatedCostCents: 50,
        effortApprovalAboveCents: 25,
        currentTimeIso: baseTime,
      });

      expect(result.decision).toBe('requires_approval');
      expect(result.source).toBe('effort_ceiling');
      expect(result.reason).toContain('Estimated cost (50¢) exceeds effort approval ceiling (25¢)');
    });
  });

  describe('Receipt & Audit Invariants', () => {
    it('produces a unique receiptId and ISO timestamp for every decision', () => {
      const input: ApprovalPostureEvaluationInput = {
        toolName: 'read_file',
        riskLevel: 'safe',
        currentTimeIso: baseTime,
      };

      const result1 = ApprovalPostureResolver.resolve(input);
      const result2 = ApprovalPostureResolver.resolve(input);

      expect(result1.receiptId).toBeDefined();
      expect(result2.receiptId).toBeDefined();
      expect(result1.receiptId).not.toBe(result2.receiptId);
      expect(result1.generatedAt).toBe(baseTime);
    });
  });
});
