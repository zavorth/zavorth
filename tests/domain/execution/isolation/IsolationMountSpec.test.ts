import { parseIsolationMountSpec } from '../../../../src/domain/execution/isolation/IsolationMountSpec.js';

const MINIMAL: Record<string, unknown> = {
  requiredKind: 'container-docker',
};

describe('IsolationMountSpec (P1.d contract schema)', () => {
  it('parses a minimal spec applying the declared defaults', () => {
    const spec = parseIsolationMountSpec(MINIMAL);
    expect(spec).not.toBeNull();
    expect(spec?.requiredKind).toBe('container-docker');
    expect(spec?.readOnlyPaths).toEqual([]);
    expect(spec?.writablePaths).toEqual([]);
    expect(spec?.envAllowlist).toEqual([]);
    expect(spec?.networkMode).toBe('open');
  });

  it('parses a fully declared spec', () => {
    const spec = parseIsolationMountSpec({
      requiredKind: 'wsl-subsystem',
      workspaceRoot: '/workspace',
      readOnlyPaths: ['/etc'],
      writablePaths: ['/tmp/out'],
      envAllowlist: ['HOME'],
      networkMode: 'loopback-only',
      subsystem: 'Ubuntu-22.04',
      cpus: 2,
      memoryMb: 2048,
    });
    expect(spec?.requiredKind).toBe('wsl-subsystem');
    expect(spec?.subsystem).toBe('Ubuntu-22.04');
    expect(spec?.networkMode).toBe('loopback-only');
    expect(spec?.cpus).toBe(2);
  });

  it('rejects unknown keys (strict schema)', () => {
    expect(parseIsolationMountSpec({ ...MINIMAL, surprise: 1 })).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse(
      `{"requiredKind":"microvm","__proto__":{"polluted":true}}`,
    );
    expect(parseIsolationMountSpec(hostile)).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects malformed kinds, paths and resource bounds', () => {
    expect(parseIsolationMountSpec({ requiredKind: 'docker' })).toBeNull();
    expect(parseIsolationMountSpec({ requiredKind: 'microvm', cpus: -1 })).toBeNull();
    expect(parseIsolationMountSpec({ requiredKind: 'microvm', memoryMb: 0 })).toBeNull();
    expect(parseIsolationMountSpec({ requiredKind: 'microvm', readOnlyPaths: [''] })).toBeNull();
    expect(parseIsolationMountSpec({ requiredKind: 'microvm', networkMode: 'wide-open' })).toBeNull();
    expect(parseIsolationMountSpec(null)).toBeNull();
    expect(parseIsolationMountSpec('text')).toBeNull();
  });
});
