import {
  normalizeCatalogEntry,
  computeContentHash,
  CatalogManifestPolicyError,
} from '../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';

describe('ZavorthCatalogManifestContract', () => {
  const validHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

  const validSample = {
    id: 'skill-whatsapp-bridge',
    name: 'WhatsApp Bridge',
    description: 'Bridges agent actions to WhatsApp messaging',
    source: 'https://github.com/zavorth/skill-whatsapp',
    kind: 'skill',
    version: '1.2.0',
    contentHash: validHash,
    permissions: ['network:whatsapp.com'],
    secrets: ['vault:whatsapp_api_token'],
    blastRadius: ['network_outbound', 'env_read'],
    compat: ['zavorth>=1.0.0'],
    lane: 'stable',
    tier: 'supervised',
    tags: ['whatsapp', 'messaging'],
    'x-author-pgp': '0x12345678',
  };

  it('validates a conformant catalog entry and preserves x-* extension fields', () => {
    const parsed = normalizeCatalogEntry(validSample);
    expect(parsed.id).toBe('skill-whatsapp-bridge');
    expect(parsed.kind).toBe('skill');
    expect(parsed.lane).toBe('stable');
    expect(parsed.tier).toBe('supervised');
    expect((parsed as Record<string, unknown>)['x-author-pgp']).toBe('0x12345678');
  });

  it('applies default values for optional arrays and status fields', () => {
    const minimal = {
      id: 'mcp-fs-tool',
      name: 'Filesystem Tool',
      description: 'Access local directory',
      source: 'git://local/fs',
      kind: 'mcp-server',
      version: '0.1.0',
      contentHash: validHash,
    };
    const parsed = normalizeCatalogEntry(minimal);
    expect(parsed.permissions).toEqual([]);
    expect(parsed.secrets).toEqual([]);
    expect(parsed.blastRadius).toEqual([]);
    expect(parsed.effects).toEqual([]);
    expect(parsed.lane).toBe('canary');
    expect(parsed.tier).toBe('probation');
    expect(parsed.tags).toEqual([]);
  });

  it('rejects entries with invalid semver format', () => {
    const invalidVersion = {
      ...validSample,
      version: 'not-a-semver',
    };
    expect(() => normalizeCatalogEntry(invalidVersion)).toThrow(CatalogManifestPolicyError);
  });

  it('rejects entries with invalid sha256 hash', () => {
    const invalidHash = {
      ...validSample,
      contentHash: 'short-hash-123',
    };
    expect(() => normalizeCatalogEntry(invalidHash)).toThrow(CatalogManifestPolicyError);
  });

  it('enforces cryptographic signature when marked as official source', () => {
    expect(() =>
      normalizeCatalogEntry(validSample, { isOfficialSource: true, requireSignatureForOfficial: true }),
    ).toThrow(/must include a valid detached cryptographic signature/);

    const signedSample = {
      ...validSample,
      signature: 'sig-ed25519-valid-detached-content',
    };
    const normalized = normalizeCatalogEntry(signedSample, { isOfficialSource: true });
    expect(normalized.signature).toBe('sig-ed25519-valid-detached-content');
  });

  it('computes sha256 contentHash accurately', () => {
    const content = 'test package content payload';
    const hash = computeContentHash(content);
    expect(hash).toHaveLength(64);
    expect(computeContentHash(Buffer.from(content, 'utf8'))).toBe(hash);
  });
});
