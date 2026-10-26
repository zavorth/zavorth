import { describe, expect, it } from '@jest/globals';
import {
  ModeErrorCode,
  parseModeId,
  parseModeSpec,
  validateSpec,
} from '../../../src/domain/modes/index.js';
import { CORE_BUILD_SPEC } from '../../../packages/code/shared/src/modes/native/core-build.ts.js';

const lookup = { get: (id: string) => (id === 'core/build' ? CORE_BUILD_SPEC : undefined) };

function baseCustom(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: '1.0',
    id: 'user/auditor',
    name: 'Auditor',
    description: 'Audits without editing.',
    source: 'user',
    version: 1,
    status: 'active',
    mission: { summary: 'Audit code for risks.', systemPrompt: 'Audit only. Never edit.' },
    workflow: { kind: 'review', requireEvidence: true },
    capabilities: { allow: ['read_files', 'search_files'], deny: ['write_files', 'execute_commands'] },
    security: { requestedTier: 'read-only', ceiling: 'read-only', network: false, approval: 'ask' },
    handoff: { allowedTargets: [], auto: false, requiresApproval: true },
    ui: { label: 'Auditor', color: '#8B5CF6', icon: 'shield' },
    ...overrides,
  };
}

describe('mode id contract', () => {
  it('accepts canonical namespaced ids', () => {
    expect(parseModeId('core/plan')).toBe('core/plan');
    expect(parseModeId('user/security-auditor')).toBe('user/security-auditor');
    expect(parseModeId('workspace/team-review')).toBe('workspace/team-review');
  });

  it('rejects ids outside the known namespaces or in the wrong shape', () => {
    expect(() => parseModeId('plan')).toThrow(ModeErrorCode.InvalidSpec);
    expect(() => parseModeId('acme/plan')).toThrow(ModeErrorCode.InvalidSpec);
    expect(() => parseModeId('core/Plan')).toThrow(ModeErrorCode.InvalidSpec);
    expect(() => parseModeId('core/--bad')).toThrow(ModeErrorCode.InvalidSpec);
    expect(() => parseModeId('core/plan/extra')).toThrow(ModeErrorCode.InvalidSpec);
  });
});

describe('mode spec schema (strict)', () => {
  it('accepts the canonical custom example shape', () => {
    const spec = parseModeSpec(baseCustom());
    expect(spec.id).toBe('user/auditor');
    expect(spec.capabilities.deny).toEqual(['write_files', 'execute_commands']);
  });

  it('rejects unknown fields (R13 — strict mode)', () => {
    const input = baseCustom({ sneaky: true });
    expect(() => parseModeSpec(input)).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('rejects an unsupported schemaVersion (R1)', () => {
    const input = baseCustom({ schemaVersion: '9.9' });
    expect(() => parseModeSpec(input)).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('rejects an unknown model role (R15)', () => {
    const input = baseCustom({ model: { role: 'godmode' } });
    expect(() => parseModeSpec(input)).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('rejects an unknown workflow kind', () => {
    const input = baseCustom({ workflow: { kind: 'yolo' } });
    expect(() => parseModeSpec(input)).toThrow(ModeErrorCode.InvalidSpec);
  });
});

describe('mode spec semantics (fail-closed)', () => {
  it('rejects a source living outside its namespace (R3)', () => {
    const spec = parseModeSpec(baseCustom({ source: 'core', id: 'user/auditor' }));
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('refuses custom registration of a core id (R3)', () => {
    const spec = parseModeSpec(baseCustom({ id: 'core/auditor', source: 'user' }));
    // source/namespace mismatch first: source user must live in user/*.
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('rejects capabilities that are both allowed and denied (R5)', () => {
    const spec = parseModeSpec(
      baseCustom({ capabilities: { allow: ['read_files'], deny: ['read_files'] } }),
    );
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('rejects unknown declared tools (R6)', () => {
    const spec = parseModeSpec(baseCustom({ tools: { allow: ['time_machine'], deny: [], ask: [] } }));
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.ToolNotFound);
  });

  it('rejects a requestedTier above the spec ceiling', () => {
    const spec = parseModeSpec(
      baseCustom({
        security: { requestedTier: 'privileged', ceiling: 'read-only', network: false, approval: 'never' },
      }),
    );
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.InvalidSpec);
  });

  it('rejects a ceiling above the creator authority (R7)', () => {
    const spec = parseModeSpec(
      baseCustom({
        security: { requestedTier: 'workspace', ceiling: 'privileged', network: false, approval: 'ask' },
        capabilities: { allow: ['read_files'], deny: [] },
        evals: [{ name: 'e', prompt: 'p', expect: 'x' }],
      }),
    );
    expect(() =>
      validateSpec(spec, { allowCoreRegistration: true, lookup, creatorCeiling: 'workspace' }),
    ).toThrow(ModeErrorCode.PermissionCeiling);
  });

  it('rejects a prompt above the hard token cap (R10)', () => {
    const long = 'x'.repeat(4000 * 4 + 400);
    const spec = parseModeSpec(baseCustom({ mission: { summary: 's', systemPrompt: long } }));
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.PromptTooLarge);
  });

  it('rejects a prompt above its own declared budget (R10)', () => {
    const text = 'x'.repeat(2000);
    const spec = parseModeSpec(
      baseCustom({ mission: { summary: 's', systemPrompt: text, maxPromptTokens: 100 } }),
    );
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.PromptTooLarge);
  });

  it('requires evals for custom modes with write or execute (R11)', () => {
    const spec = parseModeSpec(
      baseCustom({
        capabilities: { allow: ['read_files', 'write_files'], deny: [] },
        security: { requestedTier: 'workspace', ceiling: 'workspace', network: false, approval: 'ask' },
      }),
    );
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.InvalidSpec);
    const withEval = parseModeSpec(
      baseCustom({
        capabilities: { allow: ['read_files', 'write_files'], deny: [] },
        security: { requestedTier: 'workspace', ceiling: 'workspace', network: false, approval: 'ask' },
        evals: [{ name: 'writes minimally', prompt: 'fix this', expect: 'minimal diff' }],
      }),
    );
    expect(() => validateSpec(withEval, { allowCoreRegistration: true, lookup })).not.toThrow();
  });

  it('rejects secrets in declarative fields (R12)', () => {
    const spec = parseModeSpec(
      baseCustom({ metadata: { author: 'apiKey=sk-abcdefghijklmnopqrstuvwx', tags: [] } }),
    );
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.UnsafeSpec);
  });

  it('rejects executable content in the ui block (R14)', () => {
    const spec = parseModeSpec(
      baseCustom({ ui: { label: 'x', color: '#112233', icon: '<script>alert(1)</script>' } }),
    );
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup })).toThrow(ModeErrorCode.UnsafeSpec);
  });

  it('rejects an automatic handoff cycle (R9)', () => {
    const autoHandoff = { allowedTargets: ['core/build'], auto: true, requiresApproval: false };
    const registryLike = {
      get: (id: string) =>
        id === 'user/auditor'
          ? parseModeSpec(baseCustom({ handoff: autoHandoff }))
          : id === 'core/build'
            ? { ...CORE_BUILD_SPEC, handoff: { ...CORE_BUILD_SPEC.handoff, allowedTargets: ['user/auditor'], auto: true, requiresApproval: false } }
            : undefined,
    };
    const spec = parseModeSpec(baseCustom({ handoff: autoHandoff }));
    expect(() => validateSpec(spec, { allowCoreRegistration: true, lookup: registryLike, checkHandoffTargets: true })).toThrow(
      ModeErrorCode.HandoffCycle,
    );
  });
});
