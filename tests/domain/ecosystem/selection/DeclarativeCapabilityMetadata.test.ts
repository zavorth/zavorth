import {
  isDeclarativeCapabilityMetadata,
  meetsSelectionTrustLevel,
  parseDeclarativeCapabilityMetadata,
} from '../../../../src/domain/ecosystem/selection/DeclarativeCapabilityMetadata.js';

const VALID: Record<string, unknown> = {
  capabilityId: 'transport.mcp.remote',
  category: 'transport',
  tags: ['mcp', 'remote'],
  exposure: 'on-demand',
  requiredTrustLevel: 'read_only',
  supportedEnvironments: ['local', 'remote'],
  feeHint: 0,
  provenance: 'builtin',
};

describe('DeclarativeCapabilityMetadata (SelectionPlane P0)', () => {
  it('parses a valid declaration', () => {
    const parsed = parseDeclarativeCapabilityMetadata(VALID);
    expect(parsed).not.toBeNull();
    expect(parsed?.capabilityId).toBe('transport.mcp.remote');
    expect(parsed?.supportedEnvironments).toEqual(['local', 'remote']);
  });

  it('rejects unknown keys (strict schema)', () => {
    expect(parseDeclarativeCapabilityMetadata({ ...VALID, surprise: 1 })).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse('{"capabilityId":"x.y","__proto__":{"polluted":true}}');
    expect(parseDeclarativeCapabilityMetadata(hostile)).toBeNull();
  });

  it('rejects non-object and malformed inputs', () => {
    expect(parseDeclarativeCapabilityMetadata(null)).toBeNull();
    expect(parseDeclarativeCapabilityMetadata('text')).toBeNull();
    expect(parseDeclarativeCapabilityMetadata([VALID])).toBeNull();
    expect(parseDeclarativeCapabilityMetadata({ ...VALID, tags: [] })).toBeNull();
    expect(parseDeclarativeCapabilityMetadata({ ...VALID, category: 'BAD TAG' })).toBeNull();
    expect(parseDeclarativeCapabilityMetadata({ ...VALID, feeHint: -1 })).toBeNull();
  });

  it('parsed objects never carry inherited pollution', () => {
    const parsed = parseDeclarativeCapabilityMetadata(VALID);
    expect((parsed as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('type guard matches schema validation', () => {
    expect(isDeclarativeCapabilityMetadata(VALID)).toBe(true);
    expect(isDeclarativeCapabilityMetadata({ ...VALID, exposure: 'sometimes' })).toBe(false);
  });

  it('trust ordering: higher session trust satisfies lower requirements', () => {
    expect(meetsSelectionTrustLevel('system_admin', 'workspace_write')).toBe(true);
    expect(meetsSelectionTrustLevel('workspace_write', 'workspace_write')).toBe(true);
    expect(meetsSelectionTrustLevel('read_only', 'workspace_write')).toBe(false);
  });
});
