import { createHash } from 'node:crypto';
import type { GatewayCatalogSection } from './localeContracts.js';
import { diffPlaceholders } from './placeholder-validator.js';
import { diffGlossaryTerms } from './glossary.js';

export type SectionLeaves = Record<string, string>;

export interface PersistedSectionEnvelope {
  readonly schema: 2;
  readonly fingerprints: Readonly<Record<string, string>>;
  readonly section: GatewayCatalogSection;
}

export interface SectionDelta {
  readonly reusable: SectionLeaves;
  readonly pending: SectionLeaves;
}

export function isLeafKeyPath(path: string): boolean {
  return path.length > 0 && !path.startsWith('.') && !path.endsWith('.');
}

export function flattenSectionLeaves(section: GatewayCatalogSection): SectionLeaves {
  const leaves: SectionLeaves = {};
  const walk = (node: unknown, prefix: string): void => {
    if (typeof node === 'string') {
      if (prefix && isLeafKeyPath(prefix)) {
        leaves[prefix] = node;
      }
      return;
    }
    if (typeof node !== 'object' || node === null) {
      return;
    }
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const path = prefix ? `${prefix}.${key}` : key;
      walk(value, path);
    }
  };
  walk(section, '');
  return leaves;
}

export function restoreSectionFromLeaves(
  skeleton: GatewayCatalogSection,
  leaves: SectionLeaves,
): GatewayCatalogSection {
  const restore = (node: unknown, prefix: string): unknown => {
    if (typeof node === 'string') {
      return (prefix && Object.prototype.hasOwnProperty.call(leaves, prefix)) ? leaves[prefix] : node;
    }
    if (typeof node !== 'object' || node === null) {
      return node;
    }
    const restored: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const path = prefix ? `${prefix}.${key}` : key;
      restored[key] = restore(value, path);
    }
    return restored;
  };
  return restore(skeleton, '') as GatewayCatalogSection;
}

export function leafFingerprint(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function computeLeafFingerprints(leaves: SectionLeaves): Record<string, string> {
  const fingerprints: Record<string, string> = {};
  for (const [path, value] of Object.entries(leaves)) {
    fingerprints[path] = leafFingerprint(value);
  }
  return fingerprints;
}

export function encodePersistedSection(
  section: GatewayCatalogSection,
  sourceLeaves: SectionLeaves,
): string {
  const envelope: PersistedSectionEnvelope = {
    schema: 2,
    fingerprints: computeLeafFingerprints(sourceLeaves),
    section,
  };
  return JSON.stringify(envelope, null, 2);
}

export function decodePersistedSection(raw: unknown): {
  readonly envelope: PersistedSectionEnvelope | null;
  readonly legacySection: GatewayCatalogSection | null;
} {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { envelope: null, legacySection: null };
  }
  const candidate = raw as Record<string, unknown>;
  if (candidate.schema === 2) {
    const fingerprints = candidate.fingerprints;
    const section = candidate.section;
    if (
      typeof fingerprints === 'object' && fingerprints !== null && !Array.isArray(fingerprints)
      && typeof section === 'object' && section !== null && !Array.isArray(section)
    ) {
      return {
        envelope: {
          schema: 2,
          fingerprints: fingerprints as Record<string, string>,
          section: section as GatewayCatalogSection,
        },
        legacySection: null,
      };
    }
    return { envelope: null, legacySection: null };
  }
  return { envelope: null, legacySection: raw as GatewayCatalogSection };
}

export function diffSectionLeaves(
  sourceLeaves: SectionLeaves,
  envelope: PersistedSectionEnvelope | null,
): SectionDelta {
  const persistedLeaves = flattenSectionLeaves(
    envelope ? envelope.section : ({} as GatewayCatalogSection),
  );
  const fingerprints = envelope?.fingerprints ?? null;

  const reusable: SectionLeaves = {};
  const pending: SectionLeaves = {};

  for (const [path, source] of Object.entries(sourceLeaves)) {
    const persisted = persistedLeaves[path];
    if (typeof persisted !== 'string' || persisted.trim().length === 0) {
      pending[path] = source;
      continue;
    }
    const fingerprintMatches = fingerprints
      ? fingerprints[path] === leafFingerprint(source)
      : true;
    const placeholderDiff = diffPlaceholders(source, persisted);
    const glossaryDiff = diffGlossaryTerms(source, persisted);
    if (fingerprintMatches && placeholderDiff.ok && glossaryDiff.ok) {
      reusable[path] = persisted;
    } else {
      pending[path] = source;
    }
  }

  return { reusable, pending };
}
