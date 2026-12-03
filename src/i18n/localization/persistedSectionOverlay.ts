/**
 * Persisted-translation overlay.
 *
 * The on-demand translation pipeline persists every translated section under
 * the locale storage (`<locale>.<section-path>.json`), validated and
 * fingerprinted. The runtime resolution, in contrast, reads the repository
 * catalogs that ship with the product.
 *
 * This module bridges the two: for the active locale, every persisted
 * section is layered over the catalog, and every leaf the locale catalog
 * already carries keeps winning. The result is one effective catalog per
 * locale: catalog copy first, machine translation filling the gaps, English
 * last.
 *
 * The bridge is generic — it reads whatever the pipeline persisted — so a new
 * section becomes translatable for every locale without touching this file.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  computeLeafFingerprints,
  decodePersistedSection,
  flattenSectionLeaves,
  restoreSectionFromLeaves,
} from './TranslationSectionStore.js';
import { legacy_en as legacyEn } from '../../i18n/catalogs/legacy/en.js';
import { ENGLISH_CATALOG } from '../../i18n/catalogs/index.js';
import type { GatewayCatalogSection, LocalizationCatalog } from './localeContracts.js';
import type { ZavorthLocalizationService } from './ZavorthLocalizationService.js';

/** Where the on-demand pipeline persists translated sections. */
export function localeSectionStorageDir(): string {
  return path.join(os.homedir(), '.zavorth', 'locales');
}

type NestedRecord = Record<string, unknown>;

function isNestedRecord(value: unknown): value is NestedRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getNestedPath(root: unknown, dottedPath: string): unknown {
  let current: unknown = root;
  for (const segment of dottedPath.split('.')) {
    if (!isNestedRecord(current) || !(segment in current)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function setNestedPath(root: NestedRecord, dottedPath: string, value: unknown): void {
  const segments = dottedPath.split('.');
  let current: NestedRecord = root;
  for (const segment of segments.slice(0, -1)) {
    const child = current[segment];
    if (!isNestedRecord(child)) {
      current[segment] = {};
    }
    current = current[segment] as NestedRecord;
  }
  current[segments.at(-1)!] = value;
}

/** Reads one persisted section file, or null when it is absent or unreadable. */
function readPersistedSectionFile(filePath: string): {
  section: GatewayCatalogSection | null;
  fingerprints: Record<string, string> | null;
} {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const { envelope, legacySection } = decodePersistedSection(parsed);
    const section = envelope?.section ?? legacySection;
    return {
      section: isNestedRecord(section) ? (section as GatewayCatalogSection) : null,
      fingerprints: envelope?.fingerprints ?? null,
    };
  } catch {
    return { section: null, fingerprints: null };
  }
}

/**
 * The English source of a persisted section, used to tell whether the stored
 * translation still matches the current copy.
 */
function resolveSourceSection(sectionPath: string): GatewayCatalogSection | null {
  if (sectionPath.startsWith('legacy.')) {
    const key = sectionPath.slice('legacy.'.length);
    const source = (legacyEn as unknown as Record<string, unknown>)[key];
    return isNestedRecord(source) ? (source as GatewayCatalogSection) : null;
  }
  const source = (ENGLISH_CATALOG as unknown as Record<string, unknown>)[sectionPath];
  return isNestedRecord(source) ? (source as GatewayCatalogSection) : null;
}

/**
 * Layers the persisted translations of one locale over its catalog.
 *
 * Catalog leaves always win: the machine translation only fills the paths the
 * locale does not carry yet. Returns the number of sections applied.
 */
export function applyPersistedSectionOverlay(
  service: ZavorthLocalizationService,
  locale: string,
  options: { storageDir?: string } = {},
): number {
  const normalized = locale.trim().toLowerCase();
  if (!normalized) {
    return 0;
  }
  const storageDir = options.storageDir ?? localeSectionStorageDir();
  let files: string[];
  try {
    files = fs.readdirSync(storageDir);
  } catch {
    return 0;
  }

  const base = service.getCatalog(normalized);
  const next: NestedRecord = { ...(base as unknown as NestedRecord) };
  let applied = 0;

  for (const file of files) {
    if (!file.startsWith(`${normalized}.`) || !file.endsWith('.json')) {
      continue;
    }
    const sectionPath = file.slice(normalized.length + 1, -'.json'.length);
    if (!sectionPath) {
      continue;
    }
    // The flat string batch is not a section tree; it has no place in the catalog.
    if (sectionPath === 'strings') {
      continue;
    }
    const { section: persisted, fingerprints } = readPersistedSectionFile(path.join(storageDir, file));
    if (!persisted) {
      continue;
    }
    // A stored translation whose source copy changed is stale: the pipeline
    // re-translates it on the next run, so the overlay leaves it alone and
    // the English source shows until then.
    const source = resolveSourceSection(sectionPath);
    if (source && fingerprints) {
      const expected = computeLeafFingerprints(flattenSectionLeaves(source));
      const stale = Object.keys(expected).some(
        (leaf) => expected[leaf] !== fingerprints[leaf],
      ) || Object.keys(fingerprints).some((leaf) => !(leaf in expected));
      if (stale) {
        continue;
      }
    }
    const catalog = getNestedPath(base, sectionPath);
    const merged = isNestedRecord(catalog)
      ? restoreSectionFromLeaves(persisted, flattenSectionLeaves(catalog as GatewayCatalogSection))
      : persisted;
    setNestedPath(next, sectionPath, merged);
    applied += 1;
  }

  if (applied > 0) {
    service.registerDynamicCatalog(normalized, next as unknown as LocalizationCatalog);
  }
  return applied;
}
