import {
  ISOLATION_PLANE_KINDS,
  isIsolationPlaneKind,
  mapProfileIsolationToPlaneKind,
} from '../../../../src/domain/execution/isolation/IsolationPlaneKind.js';

describe('IsolationPlaneKind (P1.d canonical vocabulary)', () => {
  it('accepts exactly the six canonical kinds', () => {
    expect(ISOLATION_PLANE_KINDS).toEqual([
      'process-direct',
      'process-jailed',
      'container-docker',
      'wsl-subsystem',
      'microvm',
      'wasm-sandbox',
    ]);
    for (const kind of ISOLATION_PLANE_KINDS) {
      expect(isIsolationPlaneKind(kind)).toBe(true);
    }
  });

  it('rejects legacy and malformed labels fail-closed', () => {
    expect(isIsolationPlaneKind('docker')).toBe(false);
    expect(isIsolationPlaneKind('sandbox')).toBe(false);
    expect(isIsolationPlaneKind('process')).toBe(false);
    expect(isIsolationPlaneKind('')).toBe(false);
    expect(isIsolationPlaneKind(null)).toBe(false);
    expect(isIsolationPlaneKind(123)).toBe(false);
  });

  it('maps gateway profile isolation declarations onto canonical kinds', () => {
    expect(mapProfileIsolationToPlaneKind('local-supervised')).toBe('process-direct');
    expect(mapProfileIsolationToPlaneKind('wsl')).toBe('wsl-subsystem');
    expect(mapProfileIsolationToPlaneKind('docker')).toBe('container-docker');
  });

  it('normalizes case but never guesses unknown declarations', () => {
    expect(mapProfileIsolationToPlaneKind('Docker')).toBe('container-docker');
    expect(mapProfileIsolationToPlaneKind('  WSL  ')).toBe('wsl-subsystem');
    expect(mapProfileIsolationToPlaneKind('kubernetes')).toBeNull();
    expect(mapProfileIsolationToPlaneKind(null)).toBeNull();
    expect(mapProfileIsolationToPlaneKind('')).toBeNull();
  });
});
