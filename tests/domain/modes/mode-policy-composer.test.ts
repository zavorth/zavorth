import { describe, expect, it } from '@jest/globals';
import {
  CORE_BUILD_SPEC,
  CORE_PLAN_SPEC,
  ModeErrorCode,
  ModePolicyComposer,
  SecurityTier,
} from '../../../src/domain/modes/index.js';

const composer = new ModePolicyComposer();

describe('mode policy composer (least privilege wins)', () => {
  it('build on a privileged user still gets the execute tier it requested', () => {
    const effective = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
    });
    expect(effective.tier).toBe(SecurityTier.Execute);
    expect(effective.capabilities).toContain('execute_commands');
    expect(effective.network).toBe(false);
  });

  it('build on a workspace user is lowered to workspace — no execution (§10.2)', () => {
    const effective = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Workspace },
    });
    expect(effective.tier).toBe(SecurityTier.Workspace);
    expect(effective.capabilities).not.toContain('execute_commands');
    expect(effective.capabilities).toContain('write_files');
    expect(effective.constrainedBy).toContain('user-authority');
  });

  it('plan on a privileged user never gains power the mode did not request (§10.2)', () => {
    const effective = composer.compose({
      spec: CORE_PLAN_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
    });
    expect(effective.tier).toBe(SecurityTier.ReadOnly);
    expect(effective.capabilities).not.toContain('write_files');
  });

  it('a workspace sandbox ceiling caps an execute mode', () => {
    const effective = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
      workspace: { ceiling: SecurityTier.Workspace },
    });
    expect(effective.tier).toBe(SecurityTier.Workspace);
    expect(effective.constrainedBy).toContain('workspace-policy');
  });

  it('sandbox denies remove capabilities even inside the tier', () => {
    const effective = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
      sandbox: { deny: ['execute_commands'] },
    });
    expect(effective.tier).toBe(SecurityTier.Execute);
    expect(effective.capabilities).not.toContain('execute_commands');
  });

  it('approval pending ceiling lowers the tier until granted', () => {
    const effective = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
      approval: { ceiling: SecurityTier.ReadOnly },
    });
    expect(effective.tier).toBe(SecurityTier.ReadOnly);
    expect(effective.constrainedBy).toContain('approval-policy');
  });

  it('network requires spec consent, tier support, and sandbox consent', () => {
    // Spec consent false → no network even at privileged.
    const noConsent = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
    });
    expect(noConsent.network).toBe(false);

    // Sandbox explicitly cuts network.
    const sandboxed = composer.compose({
      spec: { ...CORE_BUILD_SPEC, security: { ...CORE_BUILD_SPEC.security, network: true } },
      userAuthority: { ceiling: SecurityTier.Privileged },
      sandbox: { allowNetwork: false },
    });
    expect(sandboxed.network).toBe(false);

    // Network is a PRIVILEGED-tier capability (PLAN §10.1): execute never
    // carries it, so the spec must request the privileged tier for it to flow.
    const executeTier = composer.compose({
      spec: { ...CORE_BUILD_SPEC, security: { ...CORE_BUILD_SPEC.security, network: true } },
      userAuthority: { ceiling: SecurityTier.Privileged },
    });
    expect(executeTier.tier).toBe(SecurityTier.Execute);
    expect(executeTier.network).toBe(false);

    // All three consent at the privileged tier → network flows.
    const granted = composer.compose({
      spec: {
        ...CORE_BUILD_SPEC,
        security: { requestedTier: 'privileged', ceiling: 'privileged', network: true, approval: 'always' },
      },
      userAuthority: { ceiling: SecurityTier.Privileged },
    });
    expect(granted.network).toBe(true);
  });

  it('lowers a demanding spec silently when the user authority is smaller (§10.2)', () => {
    const demanding = {
      ...CORE_PLAN_SPEC,
      capabilities: {
        allow: [...CORE_PLAN_SPEC.capabilities.allow, 'execute_commands'],
        deny: [...CORE_PLAN_SPEC.capabilities.deny],
      },
      security: { requestedTier: 'execute' as const, ceiling: 'privileged' as const, network: false, approval: 'ask' as const },
    };
    const effective = composer.compose({ spec: demanding, userAuthority: { ceiling: SecurityTier.Workspace } });
    // Composition is pure intersection: nothing throws, nothing widens.
    expect(effective.tier).toBe(SecurityTier.Workspace);
    expect(effective.capabilities).not.toContain('execute_commands');
    expect(effective.capabilities).toContain('read_files');
    expect(effective.constrainedBy).toContain('user-authority');
  });

  it('resolves capabilities to concrete tools through the catalog', () => {
    const effective = composer.compose({
      spec: CORE_BUILD_SPEC,
      userAuthority: { ceiling: SecurityTier.Privileged },
    });
    expect(effective.tools).toEqual(expect.arrayContaining(['read', 'write', 'edit', 'bash']));
  });
});
