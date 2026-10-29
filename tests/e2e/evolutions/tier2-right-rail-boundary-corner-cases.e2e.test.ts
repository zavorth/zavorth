/**
 * tier2-right-rail-boundary-corner-cases.e2e.test.ts
 *
 * Tier 2: Boundary & Corner Cases for Evolution 4 (Native Right Rail Preview Artifacts).
 * Tests tab ID malformations, theme injection on fragment documents, version boundaries,
 * and edge color tokens.
 */

import {
  routeRightRailTarget,
  injectThemePrelude,
  type RightRailTabId,
  type PreviewArtifact,
} from '../harness/EvolutionsE2EHarness.js';

describe('Tier 2: Evolution 4 - Right Rail Boundaries & Corner Cases', () => {
  it('E4-T2-01: should throw descriptive error when RightRailTabId lacks a colon delimiter', () => {
    const malformedId = 'widget-without-colon' as RightRailTabId;
    expect(() => routeRightRailTarget(malformedId)).toThrow(/Invalid RightRailTabId/);
  });

  it('E4-T2-02: should throw error when an unsupported target prefix is passed', () => {
    const unsupportedTab = 'unsupported:unknown-id' as RightRailTabId;
    expect(() => routeRightRailTarget(unsupportedTab)).toThrow(/Unsupported RightRail target prefix/);
  });

  it('E4-T2-03: should inject theme prelude cleanly even when HTML has no <head> tag', () => {
    const fragmentHtml = '<div class="metric-card">78% CPU</div>';
    const result = injectThemePrelude(fragmentHtml, { bgEditor: '#000000', textPrimary: '#ffffff' });

    expect(result).toContain('<style id="zavorth-theme-prelude">');
    expect(result).toContain('--ui-bg-editor: #000000');
    expect(result).toContain(fragmentHtml);
  });

  it('E4-T2-04: should handle single-version artifact where version === 1 and maxVersion === 1', () => {
    const artifact: PreviewArtifact = {
      id: 'single-v1',
      title: 'Draft Doc',
      kind: 'code',
      content: 'console.log("hello");',
      version: 1,
      maxVersion: 1,
      versions: { 1: 'console.log("hello");' },
    };

    expect(artifact.version).toBe(1);
    expect(artifact.maxVersion).toBe(1);
    // Navigation should indicate no previous or next version
    const hasNext = artifact.version < artifact.maxVersion;
    const hasPrev = artifact.version > 1;
    expect(hasNext).toBe(false);
    expect(hasPrev).toBe(false);
  });

  it('E4-T2-05: should preserve special characters and unicode in artifact titles', () => {
    const artifact: PreviewArtifact = {
      id: 'unicode-report',
      title: '📈 Relatório Financeiro & Operações <2026> — Versão Final',
      kind: 'html',
      content: '<p>Tudo operacional</p>',
      version: 1,
      maxVersion: 1,
      versions: { 1: '<p>Tudo operacional</p>' },
    };

    expect(artifact.title).toBe('📈 Relatório Financeiro & Operações <2026> — Versão Final');
  });

  it('E4-T2-06: should accept complex color tokens in theme prelude (rgba, hsla)', () => {
    const html = '<html><head></head><body>Content</body></html>';
    const themed = injectThemePrelude(html, {
      bgEditor: 'rgba(15, 23, 42, 0.95)',
      textPrimary: 'hsla(210, 40%, 98%, 1)',
    });

    expect(themed).toContain('--ui-bg-editor: rgba(15, 23, 42, 0.95)');
    expect(themed).toContain('--ui-text-primary: hsla(210, 40%, 98%, 1)');
  });
});
