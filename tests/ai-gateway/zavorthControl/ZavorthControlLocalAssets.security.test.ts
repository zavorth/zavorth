import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * The served dashboard is the only operator shell. These assertions describe the
 * surface that ships from `assets/zavorth-control` and its byte-identical
 * `assets/command-center` mirror; the demolished Vite shell no longer exists.
 */
const dashboardRoot = resolve(__dirname, '../../../assets');

const CDN_SURFACES = [
  /fonts\.googleapis|fonts\.gstatic/iu,
  /prism(?:-[a-z]+)?\.min\.(?:js|css)/iu,
  /marked\.min\.js/iu,
  /cdn\.jsdelivr/iu,
  /cdnjs\.cloudflare/iu,
];

describe('Zavorth Control local asset boundary', () => {
  it('documents the current CDN dependency surface for the served control shell', () => {
    const served = readFileSync(resolve(dashboardRoot, 'zavorth-control', 'index.html'), 'utf8');
    const mirror = readFileSync(resolve(dashboardRoot, 'command-center', 'index.html'), 'utf8');

    // The mirror is not a fork: it ships the same document byte for byte.
    expect(mirror).toBe(served);

    for (const surface of CDN_SURFACES) {
      expect(served).toMatch(surface);
    }
  });

  it('ships no inline event handler surface in the served document', () => {
    const html = readFileSync(resolve(dashboardRoot, 'zavorth-control', 'index.html'), 'utf8');

    // Every handler is bound from a module script, so the document itself
    // cannot carry an injectable `on*=` attribute.
    expect(html).not.toMatch(/\son[a-z]+\s*=/iu);
  });

  it('exposes the sales pack demo inbound action through the runtime bridge', () => {
    const bridge = readFileSync(
      resolve(dashboardRoot, 'zavorth-control', 'scripts', 'runtime-bridge.js'),
      'utf8',
    );

    expect(bridge).toContain('sendSalesPackDemoInbound');
    expect(bridge).toContain("data-sales-os-action') !== 'demo-inbound'");
  });

  it('keeps raw transport messages out of the operator chrome', () => {
    const served = readFileSync(
      resolve(dashboardRoot, 'zavorth-control', 'scripts', 'runtime-bridge.js'),
      'utf8',
    );
    const mirror = readFileSync(
      resolve(dashboardRoot, 'command-center', 'scripts', 'runtime-bridge.js'),
      'utf8',
    );

    // The mirror must stay byte-identical, or the fix would ship to only one shell.
    expect(mirror).toBe(served);

    // A transport error can carry a URL, hostname, or server detail. The chrome
    // only ever renders the sanitized value produced by the helper.
    expect(served).toContain('function operatorSafeFailureText(error, fallback)');
    expect(served).not.toMatch(/lastError\s*=\s*error\?\.message/u);
    expect(served).not.toMatch(/lastError\s*=\s*String\(\s*error/u);

    // Every `lastError` write is a reset, a fixed operator string, or the helper.
    const assignments = served.match(/lastError\s*=\s*[^;\n]+/gu) ?? [];
    expect(assignments.length).toBeGreaterThan(0);
    for (const assignment of assignments) {
      expect(assignment).toMatch(/lastError\s*=\s*(?:null|'[^']*'|operatorSafeFailureText\()/u);
    }
  });
});
