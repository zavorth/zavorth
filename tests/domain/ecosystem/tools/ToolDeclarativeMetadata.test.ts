import {
  isToolDeclarativeMetadata,
  meetsTrustLevel,
  resolveToolDeclarativeMetadata,
  toolDeclarativeMetadataSchema,
  TOOL_DECLARATIVE_METADATA_KEY,
  TOOL_EXPOSURE_MODES,
  TOOL_TRUST_LEVELS,
  UNDECLARED_TOOL_METADATA,
  type ToolDeclarativeMetadata,
} from '../../../../src/domain/ecosystem/tools/ToolDeclarativeMetadata.js';

const validMetadata: ToolDeclarativeMetadata = {
  category: 'git-versioning',
  requiredTrustLevel: 'workspace_write',
  tags: ['git', 'versioning', 'diff'],
  exposure: 'on-demand',
};

describe('ToolDeclarativeMetadata contract', () => {
  it('accepts a well-formed declaration and rejects malformed ones', () => {
    expect(toolDeclarativeMetadataSchema.safeParse(validMetadata).success).toBe(true);

    expect(isToolDeclarativeMetadata(validMetadata)).toBe(true);
    expect(isToolDeclarativeMetadata(null)).toBe(false);
    expect(isToolDeclarativeMetadata({})).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, category: '' })).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, category: 'Bad Category' })).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, requiredTrustLevel: 'root' })).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, tags: [] })).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, tags: ['Bad Tag'] })).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, exposure: 'sometimes' })).toBe(false);
    expect(isToolDeclarativeMetadata({ ...validMetadata, extra: 'field' })).toBe(false);
  });

  it('exposes the closed trust and exposure vocabularies', () => {
    expect(TOOL_TRUST_LEVELS).toEqual(['read_only', 'workspace_write', 'system_admin']);
    expect(TOOL_EXPOSURE_MODES).toEqual(['always', 'on-demand']);
  });

  it('orders trust levels monotonically for session gating', () => {
    expect(meetsTrustLevel('read_only', 'read_only')).toBe(true);
    expect(meetsTrustLevel('read_only', 'workspace_write')).toBe(false);
    expect(meetsTrustLevel('read_only', 'system_admin')).toBe(false);
    expect(meetsTrustLevel('workspace_write', 'workspace_write')).toBe(true);
    expect(meetsTrustLevel('workspace_write', 'system_admin')).toBe(false);
    expect(meetsTrustLevel('system_admin', 'read_only')).toBe(true);
  });

  it('resolves declarations carried under the metadata channel key', () => {
    expect(resolveToolDeclarativeMetadata(null)).toBeNull();
    expect(resolveToolDeclarativeMetadata(undefined)).toBeNull();
    expect(resolveToolDeclarativeMetadata({})).toBeNull();
    expect(resolveToolDeclarativeMetadata({ [TOOL_DECLARATIVE_METADATA_KEY]: 'nope' })).toBeNull();

    const resolved = resolveToolDeclarativeMetadata({ [TOOL_DECLARATIVE_METADATA_KEY]: validMetadata });
    expect(resolved).toEqual(validMetadata);
  });

  it('keeps a fail-safe legacy default for undeclared tools', () => {
    expect(UNDECLARED_TOOL_METADATA.exposure).toBe('on-demand');
    expect(UNDECLARED_TOOL_METADATA.requiredTrustLevel).toBe('read_only');
    expect(UNDECLARED_TOOL_METADATA.tags.length).toBeGreaterThan(0);
    expect(isToolDeclarativeMetadata(UNDECLARED_TOOL_METADATA)).toBe(true);
  });
});
