import fs from 'fs';
import path from 'path';

import { ZavorthControlDashboardAssetReader } from '../../src/domain/surface/presentation/zavorthControl/ZavorthControlDashboardAssetReader.js';

const ROOT = path.resolve(__dirname, '..', '..');

/**
 * The retired web-console runtime shell was never served over HTTP; it existed
 * only as text for QA gates. The surface operators actually open at
 * /zavorthControl is the built dashboard under assets/zavorth-control, so the
 * sanitization invariants are pinned there instead.
 */
const reader = new ZavorthControlDashboardAssetReader({ projectRoot: ROOT });
const script = reader.read('script');

describe('dashboard HTML sanitization', () => {
  it('reads the served dashboard script', () => {
    expect(reader.hasDashboardShell()).toBe(true);
    expect(script).not.toBe('');
  });

  it('sanitizes rendered HTML through an allow-list, not string concatenation', () => {
    expect(script).toContain('function sanitizeRenderedHtml(html, options = {})');

    // Allow-list by tag: an unknown tag is unwrapped, never kept.
    expect(script).toContain('allowedTags = options.allowTrustedUi');
    expect(script).toContain('node.replaceWith(...Array.from(node.childNodes))');

    // Inline event handlers and dangerous attributes are stripped by name.
    expect(script).toContain("name.startsWith('on') || name === 'style' || name === 'srcdoc'");
    expect(script).toContain('node.removeAttribute(attr.name)');
  });

  it('resolves URLs through a protocol allow-list', () => {
    expect(script).toContain('SAFE_LINK_PROTOCOLS');
    expect(script).toContain('SAFE_EMBED_PROTOCOLS');
    expect(script).toContain('isSafeUrl(value, SAFE_LINK_PROTOCOLS)');
    expect(script).toContain('isSafeUrl(value, SAFE_EMBED_PROTOCOLS)');
  });

  it('sanitizes class names before reusing them', () => {
    expect(script).toContain('function sanitizeClassName(value)');
    expect(script).toContain("entry.replace(/[^\\w:-]/g, '')");
  });

  it('routes the artifact body through the sanitizer', () => {
    expect(script).toContain('sanitizeRenderedHtml(bodyHtml ||');
    expect(script).toContain('artifactBody.innerHTML = sanitizeRenderedHtml(');
  });

  it('never publishes a reusable token through the renderer', () => {
    for (const carrier of ['X-Zavorth-Token', 'zavorth.runtime.webToken', 'runtime-auth-token']) {
      expect(script).not.toContain(carrier);
    }
  });
});