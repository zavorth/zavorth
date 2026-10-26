import { FORMAT_VERSIONS, assertFormatVersion } from '../../src/shared/runtime/core/formatVersions';

describe('formatVersions catalog', () => {
  it('pins the current format versions', () => {
    expect(FORMAT_VERSIONS).toEqual({
      'session-persistence': 3,
      'session-recorder': 2,
      'external-agent-capability-import-receipt': 1,
    });
  });

  it('accepts the catalog value for each format', () => {
    for (const key of Object.keys(FORMAT_VERSIONS) as Array<keyof typeof FORMAT_VERSIONS>) {
      expect(() => assertFormatVersion(key, FORMAT_VERSIONS[key])).not.toThrow();
    }
  });

  it('rejects a drifted value with the format name in the message', () => {
    expect(() => assertFormatVersion('session-recorder', 99)).toThrow(/session-recorder.*found 99.*expected 2/);
  });

  it('keeps the receipt schema string in sync with the contract literal', () => {
    const derived = `zavorth.external-agent-capability-import-receipt.v${FORMAT_VERSIONS['external-agent-capability-import-receipt']}`;
    expect(derived).toBe('zavorth.external-agent-capability-import-receipt.v1');
  });
});
