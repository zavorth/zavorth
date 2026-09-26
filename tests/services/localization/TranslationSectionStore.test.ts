import { describe, it, expect } from '@jest/globals';

import {
  computeLeafFingerprints,
  decodePersistedSection,
  diffSectionLeaves,
  encodePersistedSection,
  flattenSectionLeaves,
  leafFingerprint,
  restoreSectionFromLeaves,
} from '../../../src/services/localization/TranslationSectionStore.js';

const SOURCE_SECTION = {
  welcome: 'Welcome',
  status: { ready: 'Ready', failed: 'Failed' },
};

describe('TranslationSectionStore', () => {
  it('flattens a message tree into dot-separated leaf paths', () => {
    const leaves = flattenSectionLeaves(SOURCE_SECTION);
    expect(leaves).toEqual({
      welcome: 'Welcome',
      'status.ready': 'Ready',
      'status.failed': 'Failed',
    });
  });

  it('round-trips a section through flatten and restore', () => {
    const leaves = flattenSectionLeaves(SOURCE_SECTION);
    const restored = restoreSectionFromLeaves(SOURCE_SECTION, {
      welcome: 'Bienvenido',
      'status.ready': 'Listo',
    });
    expect(restored).toEqual({
      welcome: 'Bienvenido',
      status: { ready: 'Listo', failed: 'Failed' },
    });
    expect(flattenSectionLeaves(restored)).toEqual({
      ...leaves,
      welcome: 'Bienvenido',
      'status.ready': 'Listo',
    });
  });

  it('computes stable per-leaf fingerprints', () => {
    expect(leafFingerprint('Ready')).toBe(leafFingerprint('Ready'));
    expect(leafFingerprint('Ready')).not.toBe(leafFingerprint('Ready.'));
    expect(computeLeafFingerprints({ a: 'x' })).toEqual({ a: leafFingerprint('x') });
  });

  it('encodes and decodes a schema-2 envelope', () => {
    const encoded = encodePersistedSection(
      { welcome: 'Bienvenido' },
      { welcome: 'Welcome' },
    );
    const parsed: unknown = JSON.parse(encoded);
    const { envelope, legacySection } = decodePersistedSection(parsed);
    expect(legacySection).toBeNull();
    expect(envelope?.schema).toBe(2);
    expect(envelope?.fingerprints.welcome).toBe(leafFingerprint('Welcome'));
    expect(envelope?.section).toEqual({ welcome: 'Bienvenido' });
  });

  it('treats a raw legacy tree (pre-schema) as a legacy section', () => {
    const { envelope, legacySection } = decodePersistedSection({ welcome: 'Bienvenido' });
    expect(envelope).toBeNull();
    expect(legacySection).toEqual({ welcome: 'Bienvenido' });
  });

  it('rejects malformed envelopes entirely', () => {
    expect(decodePersistedSection({ schema: 2 }).envelope).toBeNull();
    expect(decodePersistedSection([1, 2, 3]).envelope).toBeNull();
    expect(decodePersistedSection('nope').envelope).toBeNull();
  });

  it('keeps unchanged leaves reusable and marks new, edited, and invalid leaves pending', () => {
    const sourceLeaves = {
      same: 'Same value',
      edited: 'New English copy',
      added: 'Brand new',
      corrupted: 'Keep {count}',
    };
    const envelope = decodePersistedSection(
      JSON.parse(
        encodePersistedSection(
          {
            same: 'Igual',
            edited: 'Antigo',
            corrupted: 'Perdeu placeholder',
          },
          {
            same: 'Same value',
            edited: 'Old English copy',
            corrupted: 'Keep {count}',
          },
        ),
      ),
    ).envelope;

    expect(envelope).not.toBeNull();
    const delta = diffSectionLeaves(sourceLeaves, envelope);
    expect(delta.reusable).toEqual({ same: 'Igual' });
    expect(delta.pending).toEqual({
      edited: 'New English copy',
      added: 'Brand new',
      corrupted: 'Keep {count}',
    });
  });

  it('revalidates legacy sections per leaf: valid leaves serve, invalid leaves re-translate', () => {
    const delta = diffSectionLeaves(
      { good: 'Keep {count}', bad: 'Keep {count}' },
      null,
    );
    expect(delta.reusable).toEqual({});
    expect(delta.pending).toEqual({ good: 'Keep {count}', bad: 'Keep {count}' });
  });
});
