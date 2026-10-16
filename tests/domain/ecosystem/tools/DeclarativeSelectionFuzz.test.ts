import {
  resolveToolDeclarativeMetadata,
  UNDECLARED_TOOL_METADATA,
} from '../../../../src/domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import {
  effectiveToolDeclarativeMetadata,
  getToolAffordanceRequirements,
  rankingBoostForProfile,
} from '../../../../src/shared/runtime/agent/tools/ToolExposureProfile.js';
import {
  countSatisfiedCapabilities,
  isExcludedByCapabilities,
} from '../../../../src/shared/runtime/agent/tools/TaskCapabilityDirectives.js';

/**
 * F5-1 fuzz suite: hostile/corrupt metadata must always degrade to the
 * fail-closed UNDECLARED_TOOL_METADATA fallback (least privilege: read_only,
 * on-demand, uncategorized) without throwing in the selection loop.
 */

const VALID_DECLARED = {
  category: 'git-versioning',
  requiredTrustLevel: 'system_admin',
  tags: ['git', 'versioning'],
  exposure: 'always',
};

const GARBAGE_CORPUS: unknown[] = [
  null,
  undefined,
  42,
  'a string metadata',
  true,
  [],
  ['declarative', { ...VALID_DECLARED }],
  () => undefined,
  Symbol('metadata'),
  Number.NaN,
  { declarative: 'garbage' },
  { declarative: null },
  { declarative: 42 },
  { declarative: [] },
  { declarative: { category: 42, requiredTrustLevel: null, tags: [[]], exposure: {} } },
  { declarative: { category: 'UPPER BAD!', requiredTrustLevel: 'root', tags: ['UPPER', 'has space', ''], exposure: 'sometimes' } },
  { declarative: { category: '', requiredTrustLevel: 'read_only', tags: [], exposure: 'always' } },
  { declarative: { category: 'ok', requiredTrustLevel: 'read_only', tags: ['ok'], exposure: 'always', extra: 'field' } },
  {
    declarative: {
      category: 'deep',
      requiredTrustLevel: 'read_only',
      tags: ['deep'],
      exposure: 'always',
      nested: { deeper: { deepest: { spiral: [{ a: 1 }, { b: [2, [3, [4]]] }] } } },
    },
  },
  { __proto__: { declarative: { ...VALID_DECLARED } } },
  (() => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    return circular;
  })(),
  new Date(0),
];

describe('Declarative selection fuzz (F5-1): fail-closed fallback', () => {
  it('never throws on hostile metadata and always degrades to UNDECLARED_TOOL_METADATA', () => {
    for (const garbage of GARBAGE_CORPUS) {
      expect(() => effectiveToolDeclarativeMetadata({ name: 'fuzz-tool', metadata: garbage })).not.toThrow();
      expect(effectiveToolDeclarativeMetadata({ name: 'fuzz-tool', metadata: garbage }))
        .toEqual(UNDECLARED_TOOL_METADATA);
    }
  });

  it('rejects prototype-injected declarations (own-property guard, fail-closed)', () => {
    // A hostile prototype carrying a perfectly valid (high-trust) declaration
    // must be ignored: only OWN declarative keys count.
    const inherited = Object.create({ declarative: { ...VALID_DECLARED } });
    expect(resolveToolDeclarativeMetadata(inherited)).toBeNull();
    expect(effectiveToolDeclarativeMetadata({ name: 'fuzz-tool', metadata: inherited }))
      .toEqual(UNDECLARED_TOOL_METADATA);

    // The same key as an OWN property is still honored (no false negatives).
    const own = Object.create({ declarative: { ...VALID_DECLARED } });
    Object.defineProperty(own, 'declarative', {
      value: { ...VALID_DECLARED },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    expect(resolveToolDeclarativeMetadata(own)?.requiredTrustLevel).toBe('system_admin');
  });

  it('grants no phantom ranking boost from hostile metadata', () => {
    for (const garbage of GARBAGE_CORPUS) {
      expect(() => rankingBoostForProfile('daily-ops', { name: 'fuzz-tool', metadata: garbage }, ['git'])).not.toThrow();
      expect(rankingBoostForProfile('daily-ops', { name: 'fuzz-tool', metadata: garbage }, ['git'])).toBe(0);
    }
    // Fail-closed on the safe profile regardless of metadata.
    expect(rankingBoostForProfile('safe', { name: 'ok', metadata: { declarative: { ...VALID_DECLARED } } })).toBe(0);
  });

  it('derives no phantom channel affordances from hostile metadata', () => {
    for (const garbage of GARBAGE_CORPUS) {
      expect(getToolAffordanceRequirements({ name: 'fuzz-tool', metadata: garbage })).toEqual([]);
    }
  });

  it('scores zero satisfied capabilities and never excludes on hostile metadata', () => {
    const directives = { requiredTags: ['git'], excludedTags: ['shell'], requiredCategories: ['git-versioning'] };
    for (const garbage of GARBAGE_CORPUS) {
      expect(() => countSatisfiedCapabilities(garbage, directives)).not.toThrow();
      expect(countSatisfiedCapabilities(garbage, directives)).toBe(0);
      expect(isExcludedByCapabilities(garbage, directives)).toBe(false);
    }
  });

  it('keeps Object.prototype unpolluted after the whole fuzz run', () => {
    const probe: Record<string, unknown> = {};
    expect(probe.declarative).toBeUndefined();
    expect(({} as Record<string, unknown>).category).toBeUndefined();
  });

  it('valid declared metadata still resolves normally (no fuzz false positives)', () => {
    const resolved = resolveToolDeclarativeMetadata({ declarative: { ...VALID_DECLARED } });
    expect(resolved?.category).toBe('git-versioning');
    expect(resolved?.requiredTrustLevel).toBe('system_admin');
    expect(effectiveToolDeclarativeMetadata({ name: 'ok', metadata: { declarative: { ...VALID_DECLARED } } }))
      .not.toEqual(UNDECLARED_TOOL_METADATA);
  });
});
