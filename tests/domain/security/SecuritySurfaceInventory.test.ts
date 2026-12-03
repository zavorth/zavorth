import fs from 'node:fs';
import path from 'node:path';

import {
  buildSecuritySurfaceInventory,
  SECURITY_SURFACE_FAMILIES,
  SecuritySurfaceInventoryError,
  type CanonicalSecuritySurfaceSourcePort,
  type SecuritySurfaceFamily,
  type SecuritySurfaceScopedResolutionRequest,
  type SecuritySurfaceSourceEntry,
} from '../../../src/domain/security/SecuritySurfaceInventory.js';

const EVIDENCE = [
  {
    authorityId: 'canonical-http-authority',
    locator: 'route:GET:/health',
  },
] as const;

function sourceEntry(
  overrides: Partial<SecuritySurfaceSourceEntry> = {},
): SecuritySurfaceSourceEntry {
  return {
    canonicalIdentifier: 'GET:/health',
    accessClassification: 'protected',
    identifierKind: 'static',
    evidenceReferences: EVIDENCE,
    guards: [
      {
        kind: 'authorization',
        reference: 'canonical-http-authority:route:GET:/health',
      },
    ],
    ...overrides,
  };
}

function sourcePort(
  family: SecuritySurfaceFamily,
  completeness: 'closed' | 'partial' | 'dynamic',
  entries: readonly SecuritySurfaceSourceEntry[],
  resolveScoped?: (
    request: SecuritySurfaceScopedResolutionRequest,
  ) => { readonly scopeId: string; readonly completeness: 'closed' | 'partial' | 'dynamic'; readonly entry: SecuritySurfaceSourceEntry } | null,
): CanonicalSecuritySurfaceSourcePort {
  return {
    family,
    readSnapshot: () => ({
      family,
      authority: {
        authorityId: `canonical-${family}-authority`,
        reference: `canonical:${family}`,
      },
      completeness,
      entries,
    }),
    resolveScoped,
  };
}

describe('SecuritySurfaceInventory', () => {
  it('federates canonical family identifiers without replacing or summing them', () => {
    const inventory = buildSecuritySurfaceInventory({
      sources: {
        http: sourcePort('http', 'closed', [
          sourceEntry({
            canonicalIdentifier: 'GET:/health',
            accessClassification: 'public',
            guards: [],
            justifiedAbsence: {
              reason: 'The route authority explicitly classifies this route as public.',
              evidenceReferences: EVIDENCE,
            },
          }),
          sourceEntry({
            canonicalIdentifier: 'POST:/admin',
            identifierKind: 'runtime',
          }),
        ]),
        websocket: sourcePort('websocket', 'closed', [
          sourceEntry({
            canonicalIdentifier: 'shared',
            identifierKind: 'runtime',
          }),
        ]),
        channel: sourcePort('channel', 'closed', [
          sourceEntry({
            canonicalIdentifier: 'shared',
            identifierKind: 'dynamic',
          }),
        ]),
        ipc: sourcePort('ipc', 'closed', [
          sourceEntry({ canonicalIdentifier: 'ipc:run' }),
        ]),
        'protected-job': sourcePort('protected-job', 'dynamic', [
          sourceEntry({
            canonicalIdentifier: 'job:cleanup',
            identifierKind: 'dynamic',
          }),
        ]),
      },
    });

    expect(Object.keys(inventory.families)).toEqual([...SECURITY_SURFACE_FAMILIES]);
    expect(inventory.families.http.canonicalIdentifiers).toEqual([
      'GET:/health',
      'POST:/admin',
    ]);
    expect(inventory.families.websocket.canonicalIdentifiers).toEqual(['shared']);
    expect(inventory.families.channel.canonicalIdentifiers).toEqual(['shared']);
    expect(inventory.entries.filter((entry) => entry.canonicalIdentifier === 'shared')).toHaveLength(2);
    expect(inventory.entries.every((entry) => !Object.prototype.hasOwnProperty.call(entry, 'id'))).toBe(true);

    expect(inventory.countsByFamily.http).toEqual({
      static: 1,
      runtime: 1,
      dynamic: 0,
    });
    expect(inventory.countsByFamily.websocket).toEqual({
      static: 0,
      runtime: 1,
      dynamic: 0,
    });
    expect(inventory.countsByFamily.channel).toEqual({
      static: 0,
      runtime: 0,
      dynamic: 1,
    });
    expect(inventory.countsByFamily).not.toHaveProperty('total');
    expect(inventory).not.toHaveProperty('totalCount');

    expect(inventory.resolve('websocket', 'shared').family).toBe('websocket');
    expect(inventory.resolve('channel', 'shared').family).toBe('channel');
    expect(() => inventory.resolveIdentifier('shared')).toThrow(
      SecuritySurfaceInventoryError,
    );
  });

  it('preserves authority identifier case and resolves only exact canonical identifiers', () => {
    const inventory = buildSecuritySurfaceInventory({
      sources: [
        sourcePort('http', 'closed', [
          sourceEntry({ canonicalIdentifier: 'GET:/Health' }),
          sourceEntry({ canonicalIdentifier: 'GET:/health' }),
        ]),
      ],
    });

    expect(inventory.families.http.canonicalIdentifiers).toEqual([
      'GET:/Health',
      'GET:/health',
    ]);
    expect(inventory.resolve('http', 'GET:/Health').canonicalIdentifier).toBe(
      'GET:/Health',
    );
    expect(inventory.resolve('http', 'GET:/health').canonicalIdentifier).toBe(
      'GET:/health',
    );
    expect(() => inventory.resolve('http', 'GET:/HEALTH')).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_IDENTIFIER' }),
    );

    expect(() =>
      buildSecuritySurfaceInventory({
        sources: [
          sourcePort('http', 'closed', [
            sourceEntry({ canonicalIdentifier: 'GET:/duplicate' }),
            sourceEntry({ canonicalIdentifier: 'GET:/duplicate' }),
          ]),
        ],
      }),
    ).toThrow(expect.objectContaining({ code: 'INVALID_AUTHORITY' }));
  });

  it('requires explicit access classification and guards or a justified absence', () => {
    expect(() =>
      buildSecuritySurfaceInventory({
        sources: [
          sourcePort('http', 'closed', [
            sourceEntry({
              accessClassification: undefined as never,
            }),
          ]),
        ],
      }),
    ).toThrow(/explicit public or protected classification/);

    expect(() =>
      buildSecuritySurfaceInventory({
        sources: [
          sourcePort('http', 'closed', [
            sourceEntry({ guards: [] }),
          ]),
        ],
      }),
    ).toThrow(/guards or a justified absence/);

    const inventory = buildSecuritySurfaceInventory({
      sources: [
        sourcePort('http', 'closed', [
          sourceEntry({ accessClassification: 'public' }),
        ]),
      ],
    });
    expect(inventory.resolve('http', 'GET:/health').accessClassification).toBe('public');
  });

  it('reuses the validated canonical agent inventory for native tools', () => {
    const inventory = buildSecuritySurfaceInventory();
    const native = inventory.families['native-tool'];

    expect(native.completeness).toBe('closed');
    expect(native.authority?.authorityId).toBe('agent-security-inventory');
    expect(native.canonicalIdentifiers).toEqual(
      expect.arrayContaining(['web_search', 'remote_shell', 'mcp.dynamic_tools']),
    );
    expect(native.entries.every((entry) => entry.accessClassification === 'protected')).toBe(true);
    expect(native.entries.every((entry) => entry.guards.length > 0 || entry.justifiedAbsence)).toBe(true);
    expect(native.counts.dynamic).toBe(0);
    expect(native.counts.runtime).toBe(0);
  });

  it('fails closed for unknown identifiers and incomplete family lookups', () => {
    const inventory = buildSecuritySurfaceInventory({
      sources: {
        http: sourcePort('http', 'closed', [sourceEntry()]),
        channel: sourcePort('channel', 'partial', [
          sourceEntry({ canonicalIdentifier: 'channel:partial' }),
        ]),
      },
    });

    expect(() => inventory.resolve('http', 'unknown')).toThrow(
      expect.objectContaining({ code: 'UNKNOWN_IDENTIFIER' }),
    );
    expect(() => inventory.getFamily('channel')).toThrow(
      expect.objectContaining({ code: 'INCOMPLETE_FAMILY' }),
    );
    expect(() => inventory.resolve('channel', 'channel:partial')).toThrow(
      expect.objectContaining({ code: 'INCOMPLETE_FAMILY' }),
    );
    expect(() => inventory.getFamily('websocket')).toThrow(
      expect.objectContaining({ code: 'INCOMPLETE_FAMILY' }),
    );
  });

  it('allows a partial or dynamic family only through an authority-closed scope', () => {
    const scopedEntry = sourceEntry({
      canonicalIdentifier: 'channel:scoped',
      identifierKind: 'runtime',
    });
    const inventory = buildSecuritySurfaceInventory({
      sources: [
        sourcePort(
          'channel',
          'partial',
          [scopedEntry],
          (request) => ({
            scopeId: request.scopeId,
            completeness: 'closed',
            entry: scopedEntry,
          }),
        ),
      ],
    });

    expect(() => inventory.resolve('channel', 'channel:scoped')).toThrow(
      expect.objectContaining({ code: 'INCOMPLETE_FAMILY' }),
    );
    const resolved = inventory.resolve('channel', 'channel:scoped', {
      scopeId: 'tenant-a',
    });
    expect(resolved.canonicalIdentifier).toBe('channel:scoped');
    expect(resolved.canonicalAuthorityReference.family).toBe('channel');
    expect(Object.isFrozen(resolved)).toBe(true);
  });

  it('rejects a scoped result that is not explicitly complete and exact', () => {
    const scopedEntry = sourceEntry({ canonicalIdentifier: 'channel:scoped' });
    const inventory = buildSecuritySurfaceInventory({
      sources: [
        sourcePort(
          'channel',
          'dynamic',
          [scopedEntry],
          (request) => ({
            scopeId: request.scopeId,
            completeness: 'partial',
            entry: scopedEntry,
          }),
        ),
      ],
    });

    expect(() =>
      inventory.resolveScoped('channel', 'channel:scoped', 'tenant-a'),
    ).toThrow(expect.objectContaining({ code: 'INCOMPLETE_FAMILY' }));
  });

  it('is deeply immutable and does not retain mutable source arrays', () => {
    const evidence = [{ authorityId: 'canonical-http-authority', locator: 'route:1' }];
    const entries = [
      sourceEntry({
        canonicalIdentifier: 'GET:/immutable',
        evidenceReferences: evidence,
      }),
    ];
    const inventory = buildSecuritySurfaceInventory({
      sources: [sourcePort('http', 'closed', entries)],
    });

    evidence[0].locator = 'mutated-after-build';
    (entries[0] as unknown as { canonicalIdentifier: string }).canonicalIdentifier =
      'mutated-after-build';

    expect(inventory.families.http.canonicalIdentifiers).toEqual(['GET:/immutable']);
    expect(Object.isFrozen(inventory)).toBe(true);
    expect(Object.isFrozen(inventory.families)).toBe(true);
    expect(Object.isFrozen(inventory.families.http)).toBe(true);
    expect(Object.isFrozen(inventory.families.http.entries)).toBe(true);
    expect(Object.isFrozen(inventory.entries)).toBe(true);
    expect(Object.isFrozen(inventory.entries[0])).toBe(true);
    expect(Object.isFrozen(inventory.entries[0].evidenceReferences)).toBe(true);
    expect(Object.isFrozen(inventory.entries[0].guards)).toBe(true);
    expect(Object.isFrozen(inventory.entries[0].guards[0])).toBe(true);
    expect(Object.isFrozen(inventory.countsByFamily.http)).toBe(true);
  });

  it('rejects duplicate family authorities and keeps the core independent of the desktop app', () => {
    expect(() =>
      buildSecuritySurfaceInventory({
        sources: [
          sourcePort('http', 'closed', []),
          sourcePort('http', 'closed', []),
        ],
      }),
    ).toThrow(expect.objectContaining({ code: 'DUPLICATE_AUTHORITY' }));

    const sourcePath = path.resolve(
      __dirname,
      '..',
      '..',
      '..',
      'src',
      'domain',
      'security',
      'SecuritySurfaceInventory.ts',
    );
    const source = fs.readFileSync(sourcePath, 'utf8');
    expect(source).not.toMatch(/apps[\\/]zavorth-desktop/);
  });
});
