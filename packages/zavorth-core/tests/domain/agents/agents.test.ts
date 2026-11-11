import { describe, expect, it } from 'vitest';

import {
  HANDOFF_ENVELOPE_VERSION,
  createBlockedSkillScope,
  createHandoffReceipt,
  createHandoffSnapshot,
  createPersona,
  createRosterEntry,
  createScopedSkillScope,
  evaluateSkillScope,
  renderHandoffMarkdown,
  selectUsableModel,
  type HandoffSection,
  type ModelScope,
  type RosterEntry,
} from '../../../src/domain/agents';

describe('skill scope', () => {
  it('blocks every tool of a blocked scope', () => {
    const scope = createBlockedSkillScope();

    expect(scope.mode).toBe('blocked');
    expect(evaluateSkillScope(scope, { toolId: 'read-file', writes: false })).toEqual({
      permitted: false,
      outcome: 'scope-blocked',
    });
  });

  it('denies every tool of a read-only scope', () => {
    const scope = createScopedSkillScope({ mode: 'read_only', allowedTools: ['read-file'] });

    expect(evaluateSkillScope(scope, { toolId: 'read-file', writes: false })).toEqual({
      permitted: false,
      outcome: 'read-only-scope',
    });
  });

  it('allows only the tools of a tool-limited scope', () => {
    const scope = createScopedSkillScope({ mode: 'tool_limited', allowedTools: ['read-file'] });

    expect(evaluateSkillScope(scope, { toolId: 'read-file', writes: false })).toEqual({
      permitted: true,
      outcome: 'permitted',
    });
    expect(evaluateSkillScope(scope, { toolId: 'write-file', writes: true })).toEqual({
      permitted: false,
      outcome: 'tool-not-allowed',
    });
  });

  it('allows a write that lands inside the allowed paths', () => {
    const scope = createScopedSkillScope({
      mode: 'workspace_patch',
      allowedTools: ['write-file'],
      allowedPaths: ['workspace/src'],
    });

    expect(
      evaluateSkillScope(scope, {
        toolId: 'write-file',
        writes: true,
        targetPath: 'workspace/src/app.ts',
      }),
    ).toEqual({ permitted: true, outcome: 'permitted' });
  });

  it('denies a write that lands outside the allowed paths', () => {
    const scope = createScopedSkillScope({
      mode: 'workspace_patch',
      allowedTools: ['write-file'],
      allowedPaths: ['workspace/src'],
    });

    expect(
      evaluateSkillScope(scope, {
        toolId: 'write-file',
        writes: true,
        targetPath: 'workspace/other/app.ts',
      }),
    ).toEqual({ permitted: false, outcome: 'write-outside-allowed-paths' });
  });

  it('denies a write that names no target', () => {
    const scope = createScopedSkillScope({
      mode: 'workspace_patch',
      allowedTools: ['write-file'],
      allowedPaths: ['workspace/src'],
    });

    expect(evaluateSkillScope(scope, { toolId: 'write-file', writes: true })).toEqual({
      permitted: false,
      outcome: 'write-without-target',
    });
  });

  it('denies a path that was denied explicitly', () => {
    const scope = createScopedSkillScope({
      mode: 'workspace_patch',
      allowedTools: ['write-file'],
      allowedPaths: ['workspace/src'],
      deniedPaths: ['workspace/src/secrets'],
    });

    expect(
      evaluateSkillScope(scope, {
        toolId: 'write-file',
        writes: true,
        targetPath: 'workspace/src/secrets/token.ts',
      }),
    ).toEqual({ permitted: false, outcome: 'path-denied' });
  });
});

describe('model scope', () => {
  const scope: ModelScope = {
    preferredModelIds: ['preferred-a', 'preferred-b'],
    fallbackModelIds: ['fallback-a'],
    reasoningVocabulary: ['low', 'medium'],
  };

  it('picks the first usable preferred model', () => {
    expect(selectUsableModel(scope, (modelId) => modelId === 'preferred-b')).toBe('preferred-b');
  });

  it('falls back to the fallback chain when no preferred model is usable', () => {
    expect(selectUsableModel(scope, (modelId) => modelId === 'fallback-a')).toBe('fallback-a');
  });

  it('returns null when no model of the chain is usable', () => {
    expect(selectUsableModel(scope, () => false)).toBeNull();
  });
});

describe('roster shape helper', () => {
  it('fills every section with its restrictive default', () => {
    const entry: RosterEntry = createRosterEntry({
      id: 'role-1',
      label: 'Reader',
      composition: 'researcher',
      mandate: 'Collect the evidence the team needs.',
    });

    expect(entry.capabilityScope).toEqual({
      filesystem: 'none',
      network: 'none',
      capabilityIds: [],
      toolIds: [],
      surfaces: [],
    });
    expect(entry.budget).toEqual({
      maxToolCalls: 0,
      maxWallClockMs: 0,
      maxOutputBytes: 0,
      maxNetworkCalls: 0,
    });
    expect(entry.approvalBoundary).toEqual({ required: false, requiredFor: [] });
    expect(entry.evidence).toEqual({
      requiredKinds: [],
      minimumCount: 0,
      verifierRoleIds: [],
      independentVerifierRequired: false,
    });
    expect(entry.lifecycle.cancellable).toBe(true);
    expect(entry.lifecycle.resumable).toBe(false);
    expect(entry.tags).toEqual([]);
  });

  it('keeps the sections the caller supplied', () => {
    const entry = createRosterEntry({
      id: 'role-2',
      label: 'Editor',
      composition: 'executor',
      mandate: 'Apply the approved change.',
      capabilityScope: { filesystem: 'workspace-write', network: 'trusted-only', toolIds: ['write-file'] },
      budget: { maxToolCalls: 12 },
      approvalBoundary: { required: true, requiredFor: ['write-file'] },
      tags: ['code'],
    });

    expect(entry.capabilityScope.filesystem).toBe('workspace-write');
    expect(entry.capabilityScope.network).toBe('trusted-only');
    expect(entry.capabilityScope.toolIds).toEqual(['write-file']);
    expect(entry.budget.maxToolCalls).toBe(12);
    expect(entry.budget.maxWallClockMs).toBe(0);
    expect(entry.approvalBoundary.required).toBe(true);
    expect(entry.tags).toEqual(['code']);
  });
});

describe('persona shape helper', () => {
  it('defaults to a direct, passively inspecting persona', () => {
    const persona = createPersona({
      id: 'persona-1',
      name: 'Tess',
      role: 'Reviewer',
      systemPrompt: 'Review the change and report the risks.',
      createdAt: 1_000,
      updatedAt: 2_000,
    });

    expect(persona.avatar).toBe('');
    expect(persona.isolationMode).toBe('direct');
    expect(persona.passiveInspectionEnabled).toBe(true);
    expect(persona.modelPreference).toBeUndefined();
    expect(persona.routines).toBeUndefined();
    expect(persona.posture).toBeUndefined();
    expect(persona.createdAt).toBe(1_000);
    expect(persona.updatedAt).toBe(2_000);
  });

  it('keeps the posture and the routines the caller supplied', () => {
    const persona = createPersona({
      id: 'persona-2',
      name: 'Ada',
      role: 'Operator',
      systemPrompt: 'Keep the pipeline green.',
      createdAt: 1_000,
      updatedAt: 2_000,
      isolationMode: 'docker',
      passiveInspectionEnabled: false,
      posture: {
        autonomyLevel: 'advanced',
        riskBudgetMode: 'operator',
        approvalMode: 'risk-based',
      },
      routines: [
        {
          id: 'routine-1',
          name: 'Nightly review',
          cronExpression: '0 3 * * *',
          taskPrompt: 'Review the runs of the previous day.',
          enabled: true,
        },
      ],
    });

    expect(persona.isolationMode).toBe('docker');
    expect(persona.passiveInspectionEnabled).toBe(false);
    expect(persona.posture?.autonomyLevel).toBe('advanced');
    expect(persona.routines?.[0]?.cronExpression).toBe('0 3 * * *');
  });
});

describe('handoff envelope', () => {
  const sections: readonly HandoffSection[] = [
    { id: 'active-mandate', title: 'Active mandate', body: 'Finish the migration.' },
    { id: 'next-prescribed-action', title: 'Next prescribed action', body: 'Run the suite.' },
  ];

  it('renders the sections as markdown', () => {
    const markdown = renderHandoffMarkdown(sections);

    expect(markdown).toContain('## Active mandate');
    expect(markdown).toContain('Finish the migration.');
    expect(renderHandoffMarkdown([])).toBe('');
  });

  it('builds a preview that touched nothing', () => {
    const snapshot = createHandoffSnapshot({
      generatedAt: 5_000,
      sections,
      sessionId: 'session-1',
      workspace: 'zavorth',
      operator: 'ermys',
    });

    expect(snapshot.version).toBe(HANDOFF_ENVELOPE_VERSION);
    expect(snapshot.version).toBe('zavorth-handoff-envelope-v1');
    expect(snapshot.status).toBe('preview-ready');
    expect(snapshot.generatedAt).toBe(5_000);
    expect(snapshot.sessionId).toBe('session-1');
    expect(snapshot.workspace).toBe('zavorth');
    expect(snapshot.operator).toBe('ermys');
    expect(snapshot.markdown).toBe(renderHandoffMarkdown(sections));
  });

  it('asserts in its receipt that the preview stayed inert', () => {
    const receipt = createHandoffReceipt({
      receiptId: 'receipt-1',
      issuedAt: 5_000,
      actor: { kind: 'service', id: 'zavorth-handoff' },
      summary: 'A preview.',
    });

    expect(receipt.providerCall).toBe(false);
    expect(receipt.durableMutation).toBe(false);
    expect(receipt.toolExecution).toBe(false);
    expect(receipt.secretsRedacted).toBe(true);
    expect(receipt.approvalRequiredToPersist).toBe(true);
  });
});
