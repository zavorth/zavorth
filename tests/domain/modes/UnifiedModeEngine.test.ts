import { CORE_BUILD_SPEC } from '../../../packages/code/shared/src/modes/native/core-build.js';
import { CORE_PLAN_SPEC } from '../../../packages/code/shared/src/modes/native/core-plan.js';
import { ModePolicyComposer } from '../../../packages/code/shared/src/modes/ModePolicyComposer.js';
import { SecurityTier } from '../../../packages/code/shared/src/modes/SecurityTier.js';
import { ModeAuthority } from '../../../src/domain/modes/integration/ModeAuthority.js';
import { ModeDivergenceLog } from '../../../src/domain/modes/integration/ModeDivergenceLog.js';
import { ModeApprovalCoordinatorBridge } from '../../../src/domain/modes/integration/ModeApprovalCoordinatorBridge.js';
import { resolveBackendToolsForEffectiveMode } from '../../../src/domain/modes/integration/BackendModeToolMapper.js';
import { ProviderVersionQuarantineService } from '../../../src/shared/runtime/capability/ProviderVersionQuarantineService.js';
import { CapabilityLifecycleService as LegacyQuarantineBarrel } from '../../../src/shared/runtime/capability/CapabilityLifecycleService.js';

describe('UnifiedModeEngine (Phase 1B)', () => {
  const composer = new ModePolicyComposer();

  it('allows SSRF-guarded networkRead below Privileged while keeping networkEgress closed', () => {
    const planMode = composer.compose({
      spec: CORE_PLAN_SPEC,
      userAuthority: { ceiling: SecurityTier.ReadOnly },
    });
    expect(planMode.networkRead).toBe(true);
    expect(planMode.networkEgress).toBe(false);
    expect(planMode.network).toBe(false);
    // Backend ReadOnly tier filters out write_plan_file (0 disk mutation on backend)
    expect(planMode.capabilities).not.toContain('write_plan_file');

    const buildMode = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Execute },
    });
    expect(buildMode.networkRead).toBe(true);
    expect(buildMode.networkEgress).toBe(false);

    const sandboxBlocked = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Execute },
      sandbox: { allowNetwork: false },
    });
    expect(sandboxBlocked.networkRead).toBe(false);
    expect(sandboxBlocked.networkEgress).toBe(false);
  });

  it('maps EffectiveMode capabilities + networkRead to canonical backend tools without touching CLI KNOWN_TOOLS', () => {
    const planMode = composer.compose({
      spec: CORE_PLAN_SPEC,
      userAuthority: { ceiling: SecurityTier.ReadOnly },
    });
    const tools = resolveBackendToolsForEffectiveMode(planMode);
    expect(tools).toContain('workspace.read');
    expect(tools).toContain('web_search');
    expect(tools).toContain('web_extract');
    expect(tools).toContain('update_steps');
    expect(tools).not.toContain('workspace.write');
    expect(tools).not.toContain('agent_comms');
  });

  it('isolates ModeAuthority ceilings per session and clamps by global admin ceiling', () => {
    let globalTier: SecurityTier = SecurityTier.Execute;
    const authority = new ModeAuthority(
      {
        getTier: () => globalTier,
        setTier: (next) => {
          globalTier = next;
        },
      },
      new ModeDivergenceLog(),
    );

    authority.setSessionCeiling('session-a', SecurityTier.ReadOnly);
    expect(authority.policiesFor('session-a').userAuthority.ceiling).toBe(SecurityTier.ReadOnly);
    expect(authority.policiesFor('session-b').userAuthority.ceiling).toBe(SecurityTier.Execute);

    // Attempting to escalate session-c above global admin ceiling is clamped to Execute
    const clamped = authority.setSessionCeiling('session-c', SecurityTier.Privileged);
    expect(clamped).toBe(SecurityTier.Execute);
    expect(authority.policiesFor('session-c').userAuthority.ceiling).toBe(SecurityTier.Execute);
  });

  it('resolves the exact matching proposal in ModeApprovalCoordinatorBridge when multiple are pending', async () => {
    const bridge = new ModeApprovalCoordinatorBridge({
      registerPendingApproval: () => undefined,
      approve: async () => undefined,
      reject: async () => undefined,
    });

    const firstId = await bridge.submitProposal({
      subsystemId: 'modes.switch',
      target: 'core/build',
      rationale: 'first',
      riskLevel: 'medium',
      change: { requestId: 'req-1' },
    });
    const secondId = await bridge.submitProposal({
      subsystemId: 'modes.switch',
      target: 'core/privileged',
      rationale: 'second',
      riskLevel: 'high',
      change: { requestId: 'req-2' },
    });

    const decisions: Array<{ proposalId: string; approved: boolean }> = [];
    bridge.onDecision((d) => decisions.push({ proposalId: d.proposalId, approved: d.approved }));

    bridge.resolveByRef(secondId, true, 'operator');
    expect(decisions).toEqual([{ proposalId: secondId, approved: true }]);
    expect(bridge.pending().map((p) => p.id)).toEqual([firstId]);
  });

  it('renames F26.6 service to ProviderVersionQuarantineService while preserving deprecated barrel', () => {
    expect(LegacyQuarantineBarrel).toBe(ProviderVersionQuarantineService);
    const service = new ProviderVersionQuarantineService({ failureThreshold: 2 });
    service.pin('prov-a', '1.0.0');
    expect(service.recordFailure('prov-a', ['tool_a'], 'timeout')).toBeNull();
    const quarantined = service.recordFailure('prov-a', ['tool_a'], 'timeout');
    expect(quarantined?.providerId).toBe('prov-a');
    expect(service.isQuarantined('prov-a')).toBe(true);
  });
});
