import { readFileSync, existsSync, readdirSync } from 'fs';
import { join, resolve } from 'path';


const rootDir = resolve(__dirname, '../../../');

describe('ZavorthControlBrowserPreview', () => {
  it('exposes a local browser preview script that wires the preview fixtures', () => {
    const scriptPath = join(rootDir, 'scripts', 'zavorthControl-browser-preview.ts');
    expect(existsSync(scriptPath)).toBe(true);
    const script = readFileSync(scriptPath, 'utf8');

    expect(script).toContain('buildZavorthControlZavorthControlFixturePreviewViewModel');
    expect(script).toContain('listZavorthControlZavorthControlFixturePreviewOptions');
    expect(script).toContain('ZavorthControlZavorthControlViewModel');
    expect(script).toContain('LIVE_FIXTURE_ID');
    expect(script).toContain('buildLiveViewModelFromSnapshot');

    // The live fixture authenticates with the server-owned session cookie; the
    // preview must never keep a reusable token in renderer storage.
    expect(script).toContain('CONTROL_SESSION_OPEN_PATH');
    expect(script).toContain('/api/session/renew');
    expect(script).not.toContain('sessionStorage');
  });

  it('keeps the browser preview invocable with fixture selection', () => {
    const script = readFileSync(
      join(rootDir, 'scripts', 'zavorthControl-browser-preview.ts'),
      'utf8',
    );

    // The preview runs directly through tsx (no npm wrapper); fixture selection
    // is part of the preview script CLI.
    expect(script).toContain('--fixture=');
    expect(script).toContain('listZavorthControlZavorthControlFixturePreviewOptions');
  });

  it('documents that fixture previews are an internal QA surface', () => {
    const script = readFileSync(
      join(rootDir, 'scripts', 'zavorthControl-browser-preview.ts'),
      'utf8',
    );
    const visualQa = readFileSync(
      join(rootDir, 'src', 'application', 'services', 'ZavorthControlVisualQaService.ts'),
      'utf8',
    );

    // Fixture previews stay an internal QA surface: the preview writes into the
    // internal .tmp output dir and the visual QA pipeline references the preview,
    // never the product shell.
    expect(script).toContain('.tmp", "zavorthControl-browser-preview"');
    expect(visualQa).toContain('/control/review?fixture=all');
    expect(visualQa).toContain('zavorthControl-browser-preview');
  });

  it('keeps the ZavorthControl QA surface wired to the browser preview pipeline', () => {
    const visualQaPath = join(
      rootDir,
      'src',
      'application',
      'services',
      'ZavorthControlVisualQaService.ts',
    );
    const visualQa = readFileSync(visualQaPath, 'utf8');

    expect(visualQa).toContain('/control/review?fixture=all');
    expect(visualQa).toContain('npm run qa:zavorthControl-browser-preview');
    expect(visualQa).toContain('.tmp/zavorthControl-browser-preview/index.html');
  });

  it('keeps the user-provided ZavorthControl visual wired to the runtime bridge', () => {
    // The served dashboard is the operator surface, so the visual and the
    // bridge it talks to are asserted where the browser actually loads them.
    const dashboardDir = join(rootDir, 'assets', 'zavorth-control');
    const shellPath = join(dashboardDir, 'index.html');
    const appScript = readFileSync(join(dashboardDir, 'scripts', 'app.js'), 'utf8');
    const runtimeBridge = readFileSync(
      join(dashboardDir, 'scripts', 'runtime-bridge.js'),
      'utf8',
    );
    const layoutCss = readFileSync(
      join(dashboardDir, 'styles', 'layout.css'),
      'utf8',
    );
    const shell = readFileSync(shellPath, 'utf8');
    const shippedRuntimeBundle = readdirSync(join(dashboardDir, 'assets'))
      .filter((name) => name.startsWith('runtime-control-') && name.endsWith('.js'))
      .map((name) => readFileSync(join(dashboardDir, 'assets', name), 'utf8'))
      .join('\n');

    expect(shell).toContain('core-frame');
    expect(shell).toMatch(/<script type="module"[^>]+src="\.\/assets\/[^"]+"/);
    expect(shippedRuntimeBundle).toContain('/api/auth/status');
    expect(runtimeBridge).toContain('/api/auth/status');
    expect(runtimeBridge).toContain('/api/web/zavorthControl');
    expect(runtimeBridge).toContain('Non-invasive data bridge');
    expect(runtimeBridge).not.toContain('document.body.innerHTML');
    expect(appScript).toContain('runtimeBridge.sendChat');
    expect(layoutCss).toContain('.bridge__pulse[data-auth-state="protected"]');
    expect(layoutCss).toContain('.bridge__pulse[data-auth-state="unlocked"]');
  });
});
