import { describe, expect, it } from 'vitest';

import { auditStudioAccessibility } from '../src/core/studio/StudioAccessibilityAudit';

describe('Studio HTML accessibility checks', () => {
  it('reports missing language, image alternatives, accessible names, and heading order', () => {
    expect(auditStudioAccessibility(`
      <html><body>
        <img src="hero.png">
        <button></button>
        <h1>Title</h1><h3>Skipped level</h3>
      </body></html>
    `).findings).toEqual([
      { rule: 'document-language', target: 'html' },
      { rule: 'image-alt', target: 'img' },
      { rule: 'control-name', target: 'button' },
      { rule: 'heading-order', target: 'h3' },
    ]);
  });

  it('accepts decorative images and controls with explicit or associated names', () => {
    expect(auditStudioAccessibility(`
      <html lang="pt-BR"><body>
        <img src="divider.png" alt="">
        <button aria-label="Close"></button>
        <label for="query">Search</label><input id="query">
        <a href="/home">Home</a>
        <h1>Title</h1><h2>Section</h2>
      </body></html>
    `).findings).toEqual([]);
  });

  it('caps rendered findings and says when more are available', () => {
    const result = auditStudioAccessibility(
      `<html lang="en"><body>${'<img src="x">'.repeat(205)}</body></html>`,
    );

    expect(result.findings).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });

  it('rejects documents above its documented processing bound', () => {
    expect(() => auditStudioAccessibility('x'.repeat(2_000_001))).toThrow('too large');
  });
});
