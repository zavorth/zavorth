/**
 * Templates parity characterization (ADR-058 Fase 2).
 *
 * Pins the canonical builtin template catalog contract that the new desktop
 * templates surface renders: every builtin id is listed once, carries the
 * name/summary keys the catalog resolves, and round-trips through
 * getTemplate. When a builtin is added or renamed, update this pin and the
 * parity matrix in the same commit.
 */
import { describe, expect, it } from '@jest/globals';
import { TemplatesService } from '../../../src/domain/templates/TemplatesService.js';
import { BUILTIN_TEMPLATES } from '../../../src/domain/templates/TemplatesCatalogData.js';

describe('TemplatesService builtin catalog (parity characterization)', () => {
  const service = new TemplatesService();

  it('lists every builtin template exactly once', () => {
    const catalog = service.listCatalog();
    expect(catalog.length).toBe(BUILTIN_TEMPLATES.length);
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(catalog.map((entry) => entry.id).sort()).toEqual(
      BUILTIN_TEMPLATES.map((def) => def.id).sort(),
    );
  });

  it('shapes every entry for the catalog surface', () => {
    for (const entry of service.listCatalog()) {
      expect(entry.channel).toBe('builtin');
      expect(entry.nameKey).toBe(`templates.${entry.id}.name`);
      expect(entry.summaryKey).toBe(`templates.${entry.id}.summary`);
      expect(entry.color.trim().length).toBeGreaterThan(0);
      expect(entry.shape.trim().length).toBeGreaterThan(0);
      expect(Array.isArray(entry.contents.skills)).toBe(true);
      expect(Array.isArray(entry.contents.integrations)).toBe(true);
      expect(typeof entry.contents.hasInstructions).toBe('boolean');
    }
  });

  it('round-trips every builtin through getTemplate', () => {
    for (const def of BUILTIN_TEMPLATES) {
      const found = service.getTemplate(def.id);
      expect(found?.id).toBe(def.id);
      expect(found?.contents.instructions.trim().length).toBeGreaterThan(0);
    }
    expect(service.getTemplate('does-not-exist')).toBeNull();
  });
});
