import { describe, expect, it } from 'vitest';
import {
  detectFrameBlocking,
  parseReaderDocumentFromHtml,
} from '../../../../electron/bridge/WebReaderExtractor';

describe('WebReaderExtractor', () => {
  it('detects X-Frame-Options and CSP frame-ancestors restrictions accurately', () => {
    expect(detectFrameBlocking(new Headers({ 'x-frame-options': 'SAMEORIGIN' })).blocked).toBe(true);
    expect(detectFrameBlocking(new Headers({ 'x-frame-options': 'DENY' })).blocked).toBe(true);
    expect(
      detectFrameBlocking(new Headers({ 'content-security-policy': "frame-ancestors 'self'" })).blocked,
    ).toBe(true);
    expect(detectFrameBlocking(new Headers()).blocked).toBe(false);
  });

  it('extracts title, hero image, readable paragraphs, and links from HTML pages', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>GrapheneOS Overview</title>
          <meta property="og:description" content="Hardened mobile OS for Pixel." />
          <meta property="og:image" content="/assets/hero.jpg" />
          <link rel="icon" href="/icon.png" />
        </head>
        <body>
          <article>
            <p>GrapheneOS isolates applications using hardened sandboxing and memory protections across supported devices.</p>
            <p>Network and sensor permissions can be revoked per app cleanly without breaking core OS updates.</p>
            <a href="/features">Security Features</a>
          </article>
        </body>
      </html>
    `;

    const result = parseReaderDocumentFromHtml(
      html,
      'https://example.org/overview',
      new Headers({ 'x-frame-options': 'SAMEORIGIN' }),
      200,
    );

    expect(result.ok).toBe(true);
    expect(result.frameBlocked).toBe(true);
    expect(result.title).toBe('GrapheneOS Overview');
    expect(result.heroImageUrl).toBe('https://example.org/assets/hero.jpg');
    expect(result.faviconUrl).toBe('https://example.org/icon.png');
    expect(result.paragraphs).toHaveLength(2);
    expect(result.links[0]).toEqual({ title: 'Security Features', url: 'https://example.org/features' });
  });
});
