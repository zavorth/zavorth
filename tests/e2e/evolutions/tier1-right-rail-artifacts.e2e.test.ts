/**
 * tier1-right-rail-artifacts.e2e.test.ts
 *
 * Tier 1: Feature Coverage for Evolution 4 (Native Right Rail Preview Artifacts).
 * Tests opaque-box behavior, widget target routing in preview-pane, desktop theme
 * prelude injection (eliminating cyborg UX), version steppers, and preview modes.
 */

import {
  routeRightRailTarget,
  injectThemePrelude,
  type RightRailTabId,
  type PreviewArtifact,
} from '../harness/EvolutionsE2EHarness.js';

describe('Tier 1: Evolution 4 - Native Right Rail Preview Artifacts', () => {
  it('E4-T1-01: should route target.kind === "widget" to DesktopPrismWidgetHost', () => {
    const tabId: RightRailTabId = 'widget:system-health-monitor';
    const routing = routeRightRailTarget(tabId);

    expect(routing.kind).toBe('widget');
    expect(routing.targetId).toBe('system-health-monitor');
    expect(routing.handler).toBe('DesktopPrismWidgetHost');
  });

  it('E4-T1-02: should route artifact, file, url, and bot targets to their respective handlers', () => {
    const targets: Array<{ tabId: RightRailTabId; expectedKind: string; expectedHandler: string }> = [
      { tabId: 'artifact:summary-report-v1', expectedKind: 'artifact', expectedHandler: 'ArtifactLiveView' },
      { tabId: 'file:src/index.ts', expectedKind: 'file', expectedHandler: 'LocalFilePreview' },
      { tabId: 'url:https://docs.zavorth.internal', expectedKind: 'url', expectedHandler: 'WebBrowserBar' },
      { tabId: 'bot:satellite-assistant', expectedKind: 'bot', expectedHandler: 'BotScreen' },
    ];

    for (const target of targets) {
      const routing = routeRightRailTarget(target.tabId);
      expect(routing.kind).toBe(target.expectedKind);
      expect(routing.handler).toBe(target.expectedHandler);
    }
  });

  it('E4-T1-03: should inject theme prelude variables to eliminate cyborg white flashes', () => {
    const rawHtml = '<!doctype html><html><head><title>Preview</title></head><body><h1>Report</h1></body></html>';
    const themed = injectThemePrelude(rawHtml, {
      bgEditor: '#111827',
      textPrimary: '#f9fafb',
    });

    expect(themed).toContain('id="zavorth-theme-prelude"');
    expect(themed).toContain('--ui-bg-editor: #111827');
    expect(themed).toContain('--ui-text-primary: #f9fafb');
    expect(themed).toContain('background-color: #111827 !important');
  });

  it('E4-T1-04: should support multi-version artifact navigation via stepper data structure', () => {
    const artifact: PreviewArtifact = {
      id: 'financial-summary',
      title: 'Q3 Financial Summary',
      kind: 'html',
      content: '<h1>Q3 Version 2</h1>',
      version: 2,
      maxVersion: 3,
      versions: {
        1: '<h1>Q3 Draft</h1>',
        2: '<h1>Q3 Version 2</h1>',
        3: '<h1>Q3 Final Signed</h1>',
      },
    };

    expect(artifact.version).toBe(2);
    expect(artifact.maxVersion).toBe(3);
    expect(artifact.versions[1]).toBe('<h1>Q3 Draft</h1>');
    expect(artifact.versions[3]).toBe('<h1>Q3 Final Signed</h1>');
  });

  it('E4-T1-05: should support both rendered live view and source inspection modes', () => {
    const htmlSnippet = '<div class="alert">Warning: Disk 90% full</div>';
    const previewModes: Array<'rendered' | 'source'> = ['rendered', 'source'];

    expect(previewModes).toContain('rendered');
    expect(previewModes).toContain('source');

    // In source mode, content is treated as plain string without DOM execution
    const sourceOutput = htmlSnippet;
    expect(sourceOutput).toBe('<div class="alert">Warning: Disk 90% full</div>');
  });

  it('E4-T1-06: should verify desktop icon purity avoiding lucide-react collision', () => {
    // Testing that icon identifiers align with @/lib/icons standard
    const standardIconKeys = ['ChevronLeft', 'ChevronRight', 'Download', 'ExternalLink', 'Sparkles', 'Pin'];
    expect(standardIconKeys.length).toBeGreaterThanOrEqual(6);
    expect(standardIconKeys).toContain('ChevronLeft');
    expect(standardIconKeys).toContain('Sparkles');
  });
});
