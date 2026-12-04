import path from 'node:path';
import {
  auditTestOwnership,
  findGroupOwners,
  validateOwnershipExemptions,
} from '../../scripts/audit-jest-group-coverage.mjs';
import { resolveReportPath } from '../../scripts/run-jest-ci-groups.mjs';

describe('Jest group ownership', () => {
  it('assigns dedicated and umbrella groups without duplication', () => {
    expect(findGroupOwners('tests/runtime/agent/AgentRuntime.test.ts')).toEqual(['runtime-agent']);
    expect(findGroupOwners('tests/runtime/sessions/SessionRuntime.test.ts')).toEqual(['runtime-sessions']);
    expect(findGroupOwners('tests/runtime/RuntimeHost.test.ts')).toEqual(['runtime-other']);
  });

  it('keeps exact-file shared-surface contracts out of the domain umbrella', () => {
    expect(findGroupOwners('tests/domain/surface/SharedSurfaceCommandService.tasks.test.ts')).toEqual([
      'domain-shared',
    ]);
    expect(findGroupOwners('tests/domain/surface/SharedSurfaceCallbackCommandPolicy.test.ts')).toEqual([
      'domain-shared',
    ]);
  });

  it('assigns source and devtools tests to their explicit owners', () => {
    // src/ai-gateway ships Vitest-only suites for the standalone app; they are
    // intentionally outside the Jest harness and therefore have no Jest owner.
    expect(findGroupOwners('src/ai-gateway/lib/memory/__tests__/schemas.test.ts')).toEqual([]);
    expect(findGroupOwners('src/domain/security/application/ReceiptIntegrityService.test.ts')).toEqual([
      'domain-services',
    ]);
    expect(findGroupOwners('src/shared/example/Example.test.ts')).toEqual(['platform']);
    expect(findGroupOwners('devtools/tests/DemoServicesFacade.test.ts')).toEqual(['platform']);
  });

  it('reports tests without a group', () => {
    const audit = auditTestOwnership(['outside/Orphan.test.ts']);

    expect(audit).toEqual({
      discovered: 1,
      valid: 0,
      missing: ['outside/Orphan.test.ts'],
      duplicates: [],
      exempted: [],
    });
  });

  it('reports tests claimed by more than one group', () => {
    const groups = [
      { id: 'one', paths: ['tests/example'] },
      { id: 'two', paths: ['tests/example'] },
    ];

    expect(auditTestOwnership(['tests/example/Example.test.ts'], groups)).toEqual({
      discovered: 1,
      valid: 0,
      missing: [],
      duplicates: [{ path: 'tests/example/Example.test.ts', owners: ['one', 'two'] }],
      exempted: [],
    });
  });

  it('counts duplicate input paths only once', () => {
    const audit = auditTestOwnership([
      'tests/security/Security.test.ts',
      'tests/security/Security.test.ts',
    ]);

    expect(audit).toMatchObject({ discovered: 1, valid: 1, missing: [], duplicates: [] });
  });

  it('keeps temporary exemptions visible instead of counting them as owned', () => {
    const exemptions = [{
      path: 'tests/apps/zavorth-desktop',
      owner: 'desktop',
      reason: 'Desktop shell work in progress.',
      expiresAt: '2027-02-28',
    }];
    const audit = auditTestOwnership(
      ['tests/apps/zavorth-desktop/DesktopWorkspace.test.ts'],
      undefined,
      exemptions,
    );

    expect(audit).toMatchObject({ discovered: 1, valid: 0, missing: [], duplicates: [] });
    expect(audit.exempted).toEqual([{
      path: 'tests/apps/zavorth-desktop/DesktopWorkspace.test.ts',
      owner: 'desktop',
      reason: 'Desktop shell work in progress.',
      expiresAt: '2027-02-28',
    }]);
  });

  it('rejects expired or duplicate exemptions', () => {
    const exemptions = [
      { path: 'tests/old', owner: 'core', reason: 'Temporary.', expiresAt: '2026-01-01' },
      { path: 'tests/old', owner: 'core', reason: 'Duplicate.', expiresAt: '2027-01-01' },
    ];

    expect(validateOwnershipExemptions(exemptions, new Date('2026-11-21T12:00:00Z'))).toEqual([
      'Exemption tests/old expired on 2026-01-01.',
      'Duplicate exemption path: tests/old.',
    ]);
  });
});

describe('Jest report paths', () => {
  it('uses an explicit report path over the report directory', () => {
    expect(resolveReportPath({
      explicitPath: 'coverage/custom.json',
      reportDirectory: 'coverage/test-time',
      groups: [{ id: 'api' }],
      selection: { shard: null },
    })).toBe('coverage/custom.json');
  });

  it('names single-group and sharded reports deterministically', () => {
    expect(resolveReportPath({
      explicitPath: null,
      reportDirectory: 'coverage/test-time',
      groups: [{ id: 'platform' }],
      selection: { shard: '1/2' },
    })).toBe(path.join('coverage/test-time', 'platform-shard-1-of-2.json'));
  });

  it('names a multi-group report and supports disabled reporting', () => {
    const input = {
      explicitPath: null,
      reportDirectory: 'coverage/test-time',
      groups: [{ id: 'api' }, { id: 'security' }],
      selection: { shard: null },
    };
    expect(resolveReportPath(input)).toBe(path.join('coverage/test-time', 'jest-groups.json'));
    expect(resolveReportPath({ ...input, reportDirectory: null })).toBeNull();
  });
});
