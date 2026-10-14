/**
 * injectCanvasTelemetryAgent tests — the pure string helper that splices the
 * canvas runtime telemetry agent into preview srcDoc documents. The helper
 * lives in the ZavorthControlCanvasPanel module (exported, headless, no DOM
 * APIs); ts-jest transforms the .tsx panel fine in the node environment
 * because nothing in its module scope touches the DOM at import time.
 */

import { describe, expect, it } from '@jest/globals';
import { injectCanvasTelemetryAgent } from '../../../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.js';

const AGENT_MARKER = '/* zavorth:telemetry-agent */';

describe('injectCanvasTelemetryAgent', () => {
  it('places the agent script inside <head> before the existing head content', () => {
    const html = [
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="utf-8">',
      '  <title>preview</title>',
      '  <script>console.log("original head script");</script>',
      '</head>',
      '<body><p>body</p></body>',
      '</html>',
    ].join('\n');

    const injected = injectCanvasTelemetryAgent(html);

    const headOpen = injected.indexOf('<head>');
    const markerAt = injected.indexOf(AGENT_MARKER);
    const metaAt = injected.indexOf('<meta charset="utf-8">');
    const originalScriptAt = injected.indexOf('original head script');
    const bodyAt = injected.indexOf('<body>');

    expect(markerAt).toBeGreaterThan(headOpen);
    expect(markerAt).toBeLessThan(metaAt);
    expect(markerAt).toBeLessThan(originalScriptAt);
    expect(markerAt).toBeLessThan(bodyAt);
    // Original content is preserved untouched after the injected script.
    expect(injected).toContain('<title>preview</title>');
    expect(injected).toContain('<p>body</p>');
  });

  it('prepends the agent script to headless content', () => {
    const html = '<p>just a fragment</p>';
    const injected = injectCanvasTelemetryAgent(html);

    expect(injected.startsWith('<script>')).toBe(true);
    expect(injected.indexOf(AGENT_MARKER)).toBeLessThan(injected.indexOf('<p>just a fragment</p>'));
    expect(injected).toContain('<p>just a fragment</p>');
  });

  it('falls back to a position right after <body> when only a body exists', () => {
    const html = '<body><main>content</main></body>';
    const injected = injectCanvasTelemetryAgent(html);

    const bodyOpen = injected.indexOf('<body>');
    const markerAt = injected.indexOf(AGENT_MARKER);
    const contentAt = injected.indexOf('<main>content</main>');

    expect(markerAt).toBeGreaterThan(bodyOpen);
    expect(markerAt).toBeLessThan(contentAt);
  });

  it('is idempotent: a second injection keeps exactly one agent script', () => {
    const html = '<html><head><title>t</title></head><body></body></html>';
    const once = injectCanvasTelemetryAgent(html);
    const twice = injectCanvasTelemetryAgent(once);

    expect(twice).toBe(once);
    expect(twice.split(AGENT_MARKER).length - 1).toBe(1);
    expect(twice.split('<script>').length - 1).toBe(1);
  });

  it('injects the runtime telemetry payload (window.onerror + canonical channel)', () => {
    const injected = injectCanvasTelemetryAgent('<html><head></head><body></body></html>');

    expect(injected).toContain('window.onerror');
    expect(injected).toContain("'zavorth.canvas.telemetry'");
  });
});
