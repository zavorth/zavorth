import fs from 'node:fs';
import path from 'node:path';

/**
 * Operator surface renderer sources that must never carry a reusable token.
 *
 * The surface authenticates with a renewable HttpOnly control-session cookie the
 * server owns. Every file below is renderer-visible code: source, the readable
 * legacy bridge, and the minified bundles the browser actually downloads. A
 * reusable token surviving in any of them defeats the cookie, because anything
 * the renderer can read an attacker who reaches the renderer can read.
 */
const RENDERER_SOURCES = [
  'src/presentation/zavorth-control/public/zavorth-control-vite-shell/scripts/app.js',
  'assets/zavorth-control/scripts/runtime-bridge.js',
  'assets/command-center/scripts/runtime-bridge.js',
  'src/presentation/zavorth-control/public/zavorth-control-vite-shell/scripts/runtime-bridge.js',
];

/** Minified bundles shipped to the browser next to the operator surface. */
const RENDERER_BUNDLES = [
  'assets/zavorth-control/assets/runtime-control-XH7jYGYU.js',
  'assets/command-center/assets/runtime-control-XH7jYGYU.js',
  'assets/zavorth-control/assets/settings-control-A6JnkJkP.js',
  'assets/command-center/assets/settings-control-A6JnkJkP.js',
];

/**
 * Carriers of a reusable token in the browser.
 *
 * The named header and storage keys are the legacy credential channel; the
 * URL fragment is how the CLI used to hand a token to a tab. None of them may
 * appear in renderer code, in either spelling of the credential header.
 */
const REUSABLE_TOKEN_CARRIERS = [
  'X-Zavorth-Token',
  'x-zavorth-token',
  'zavorth.zavorthControl.webToken',
  'zavorth.runtime.webToken',
  '#token=',
];

function read(relativePath: string): string {
  return fs.readFileSync(path.resolve(__dirname, '..', '..', relativePath), 'utf8');
}

describe('browser authentication token storage', () => {
  it.each(RENDERER_SOURCES)('holds no reusable token in %s', (relativePath) => {
    const source = read(relativePath);

    for (const carrier of REUSABLE_TOKEN_CARRIERS) {
      expect(source).not.toContain(carrier);
    }
    expect(source).not.toMatch(/sessionStorage\.setItem\([^)]*[Tt]oken/);
    expect(source).not.toMatch(/localStorage\.setItem\([^)]*[Tt]oken/);
  });

  it.each(RENDERER_BUNDLES)('holds no reusable token in %s', (relativePath) => {
    const bundle = read(relativePath);

    for (const carrier of REUSABLE_TOKEN_CARRIERS) {
      expect(bundle).not.toContain(carrier);
    }
    expect(bundle).not.toMatch(/sessionStorage\.(get|set)Item\([^)]*[Tt]oken/);
    expect(bundle).not.toMatch(/localStorage\.(get|set)Item\([^)]*[Tt]oken/);
  });

  it('keeps the operator session identifier out of the reusable-token channel', () => {
    const shellSource = read('src/presentation/zavorth-control/public/zavorth-control-vite-shell/scripts/runtime-bridge.js');

    // The shell is a view of the session lifecycle, not the credential itself.
    expect(shellSource).toContain('SESSION_STORAGE_KEY');
    expect(shellSource).not.toContain('webToken');
  });

  it('opens, renews, and closes the control session over the same origin', () => {
    const sessionSource = read('src/presentation/zavorth-control/public/zavorth-control-vite-shell/scripts/runtime-bridge.js');

    expect(sessionSource).toContain("CONTROL_SESSION_OPEN_PATH = '/api/session'");
    expect(sessionSource).toContain("CONTROL_SESSION_RENEW_PATH = '/api/session/renew'");
    // The credential travels as a same-origin cookie, never as a header the
    // renderer would have to read or remember.
    expect(sessionSource).toContain("credentials: 'same-origin'");
    expect(sessionSource).not.toContain('X-Zavorth-Token');
  });

  it('removes a legacy token from the address bar without reading it', () => {
    const sessionSource = read('src/presentation/zavorth-control/public/zavorth-control-vite-shell/scripts/runtime-bridge.js');

    expect(sessionSource).toContain('scrubLegacyTokenFromLocation');
    expect(sessionSource).not.toContain("sessionStorage.getItem('zavorth");
  });

  it('stores mobile supervision tokens via the mobile service session mechanism', () => {
    const mobileSource = fs.readFileSync(
      path.resolve(
        __dirname,
        '..',
        '..',
        'src/domain/surface/presentation/web-app/web-app-supervision-route/mobileSupervisionRoutes.ts',
      ),
      'utf8',
    );

    expect(mobileSource).toContain('ZavorthMobileSupervisionService');
    expect(mobileSource).toContain('validateSessionToken');
    expect(mobileSource).toContain('generateSessionToken');
  });
});

describe('CLI remote documentation egress', () => {
  it('exists as a CLI collection namespace module', () => {
    const repositoryRoot = path.resolve(__dirname, '..', '..');
    const source = fs.readFileSync(
      path.join(repositoryRoot, 'src/presentation/cli/ZavorthCliCollectionNamespace.ts'),
      'utf8',
    );

    expect(source).toContain('runCollection');
    expect(source).toContain('runDocs');
  });
});