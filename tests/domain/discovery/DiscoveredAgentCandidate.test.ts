import type { DiscoveredAgentCandidate } from '../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import {
  computeDiscoveredAgentFingerprint,
  dedupeDiscoveredAgentCandidates,
  isDiscoveredAgentCandidate,
  isDiscoveredAgentFingerprint,
  parseDiscoveredAgentCandidate,
} from '../../../src/domain/external-agents/discovery/DiscoveredAgentCandidate.js';

const VALID: Record<string, unknown> = {
  fingerprint: 'a'.repeat(64),
  sourceKind: 'workspace-manifest',
  evidence: ['workspace manifest /tools/agents.json listed the worker'],
};

function validCandidate(overrides: Record<string, unknown> = {}): DiscoveredAgentCandidate {
  const parsed = parseDiscoveredAgentCandidate({ ...VALID, ...overrides });
  if (!parsed) {
    throw new Error('fixture must be a valid candidate');
  }
  return parsed;
}

describe('DiscoveredAgentCandidate (discovery P1.b.1)', () => {
  it('parses a valid minimal candidate', () => {
    const parsed = parseDiscoveredAgentCandidate(VALID);
    expect(parsed).not.toBeNull();
    expect(parsed?.fingerprint).toBe('a'.repeat(64));
    expect(parsed?.sourceKind).toBe('workspace-manifest');
    expect(parsed?.evidence).toEqual(['workspace manifest /tools/agents.json listed the worker']);
    expect(parsed?.rawManifest).toBeUndefined();
    expect(parsed?.declaredCapabilities).toBeUndefined();
  });

  it('parses a candidate with raw manifest and declared capabilities', () => {
    const parsed = parseDiscoveredAgentCandidate({
      ...VALID,
      rawManifest: { name: 'demo-agent', version: '1.0.0' },
      declaredCapabilities: ['tool.search', 'tool.invoke'],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.rawManifest).toEqual({ name: 'demo-agent', version: '1.0.0' });
    expect(parsed?.declaredCapabilities).toEqual(['tool.search', 'tool.invoke']);
  });

  it('rejects unknown keys (strict schema)', () => {
    expect(parseDiscoveredAgentCandidate({ ...VALID, surprise: 1 })).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse(
      `{"fingerprint":"${'a'.repeat(64)}","sourceKind":"mcp-config","evidence":["x"],"__proto__":{"polluted":true}}`,
    );
    expect(parseDiscoveredAgentCandidate(hostile)).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, constructor: Object.prototype.constructor })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, prototype: { poisoned: true } })).toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects non-object and malformed inputs', () => {
    expect(parseDiscoveredAgentCandidate(null)).toBeNull();
    expect(parseDiscoveredAgentCandidate('text')).toBeNull();
    expect(parseDiscoveredAgentCandidate([VALID])).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, fingerprint: 'short' })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, fingerprint: 'Z'.repeat(64) })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, sourceKind: 'gut-feeling' })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, evidence: [] })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, evidence: ['ok', ''] })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, evidence: 'workspace manifest' })).toBeNull();
    expect(parseDiscoveredAgentCandidate({ ...VALID, declaredCapabilities: [''] })).toBeNull();
  });

  it('type guard matches schema validation', () => {
    expect(isDiscoveredAgentCandidate(VALID)).toBe(true);
    expect(isDiscoveredAgentCandidate({ ...VALID, sourceKind: 'gut-feeling' })).toBe(false);
    expect(isDiscoveredAgentFingerprint('a'.repeat(64))).toBe(true);
    expect(isDiscoveredAgentFingerprint('A'.repeat(64))).toBe(false);
    expect(isDiscoveredAgentFingerprint('not-hex')).toBe(false);
  });

  it('computes deterministic sha-256 fingerprints over transport::endpoint::path', () => {
    const base = computeDiscoveredAgentFingerprint({
      transport: 'cli',
      endpoint: '/usr/bin/coder',
      resourcePath: '/workspace',
    });
    expect(base).toMatch(/^[a-f0-9]{64}$/);
    expect(base).toBe(
      computeDiscoveredAgentFingerprint({ transport: 'cli', endpoint: '/usr/bin/coder', resourcePath: '/workspace' }),
    );
    expect(base).not.toBe(computeDiscoveredAgentFingerprint({ transport: 'cli', endpoint: '/usr/bin/other-agent' }));
    expect(base).not.toBe(
      computeDiscoveredAgentFingerprint({ transport: 'acp', endpoint: '/usr/bin/coder', resourcePath: '/workspace' }),
    );
    expect(base).not.toBe(
      computeDiscoveredAgentFingerprint({ transport: 'cli', endpoint: '/usr/bin/coder', resourcePath: '/elsewhere' }),
    );
    // Whitespace is normalized so the same target never yields two identities.
    expect(computeDiscoveredAgentFingerprint({ transport: ' cli ', endpoint: ' /usr/bin/coder ' })).toBe(
      computeDiscoveredAgentFingerprint({ transport: 'cli', endpoint: '/usr/bin/coder' }),
    );
  });

  it('refuses to fingerprint candidates without a transport or endpoint anchor', () => {
    expect(computeDiscoveredAgentFingerprint({ transport: '', endpoint: '/usr/bin/coder' })).toBeNull();
    expect(computeDiscoveredAgentFingerprint({ transport: 'cli', endpoint: '   ' })).toBeNull();
  });

  it('deduplicates by fingerprint keeping the first occurrence and insertion order', () => {
    const first = validCandidate();
    const second = validCandidate({ fingerprint: 'b'.repeat(64), sourceKind: 'mcp-config' });
    const duplicateOfFirst = validCandidate();
    expect(dedupeDiscoveredAgentCandidates([first, second, duplicateOfFirst])).toEqual([first, second]);
    expect(dedupeDiscoveredAgentCandidates([])).toEqual([]);
  });
});
