import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ZavorthControlDashboardAssetReader,
  ZAVORTH_CONTROL_DASHBOARD_ASSET_DIR,
} from '../../../../../src/domain/surface/presentation/zavorthControl/ZavorthControlDashboardAssetReader.js';

const REPOSITORY_ROOT = path.resolve(__dirname, '../../../../..');

function makeTempDashboard(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-dashboard-'));
  const assetRoot = path.join(root, ...ZAVORTH_CONTROL_DASHBOARD_ASSET_DIR);
  fs.mkdirSync(path.join(assetRoot, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(assetRoot, 'styles'), { recursive: true });
  fs.writeFileSync(path.join(assetRoot, 'index.html'), '<html><body id="core-frame">dashboard</body></html>');
  fs.writeFileSync(path.join(assetRoot, 'scripts', 'runtime-bridge.js'), 'function requestControlSession() {}');
  fs.writeFileSync(path.join(assetRoot, 'scripts', 'app.js'), 'function addAttachmentFiles() {}');
  fs.writeFileSync(path.join(assetRoot, 'styles', 'base.css'), '.core-frame { display: grid; }');
  return root;
}

describe('ZavorthControlDashboardAssetReader', () => {
  const tempRoots: string[] = [];

  afterEach(() => {
    while (tempRoots.length > 0) {
      const target = tempRoots.pop();
      if (target && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  it('resolves the served dashboard root inside the running project', () => {
    const reader = new ZavorthControlDashboardAssetReader({ projectRoot: REPOSITORY_ROOT });

    expect(reader.getAssetRoot()).toBe(path.join(REPOSITORY_ROOT, ...ZAVORTH_CONTROL_DASHBOARD_ASSET_DIR));
    expect(reader.hasDashboardShell()).toBe(true);
  });

  it('reads the shipped shell, scripts and styles of this checkout', () => {
    const reader = new ZavorthControlDashboardAssetReader({ projectRoot: REPOSITORY_ROOT });
    const html = reader.read('html');
    const script = reader.read('script');
    const styles = reader.read('styles');

    expect(html).toMatch(/<!doctype html>/i);
    expect(script.length).toBeGreaterThan(1000);
    expect(styles.length).toBeGreaterThan(1000);

    // The dashboard shell is the canonical operator surface, not the retired shell.
    for (const marker of [
      'id="core-frame"',
      'id="neural-stream"',
      'id="trust-rail"',
      'id="sector-terminal"',
      'id="cmd-palette"',
    ]) {
      expect(html).toContain(marker);
    }

    // Control-session lifecycle instead of a reusable browser token.
    for (const marker of [
      'requestControlSession',
      'renewControlSession',
      'closeControlSession',
      'scrubLegacyTokenFromLocation',
    ]) {
      expect(script).toContain(marker);
    }

    for (const marker of [
      'grid-template-columns: repeat(auto-fit',
      '@media (max-width: 640px)',
      'flex-wrap: wrap',
    ]) {
      expect(styles).toContain(marker);
    }
  });

  it('never reports a reusable-token carrier on the shipped dashboard', () => {
    const reader = new ZavorthControlDashboardAssetReader({ projectRoot: REPOSITORY_ROOT });
    const assets = [reader.read('html'), reader.read('script'), reader.read('styles')];

    for (const text of assets) {
      expect(text).not.toContain('X-Zavorth-Token');
      expect(text).not.toContain('zavorth.runtime.webToken');
      expect(text).not.toContain('runtime-auth-token');
      expect(text).not.toContain('Cole o token');
    }
  });

  it('reads the bridge script before the app script', () => {
    const root = makeTempDashboard();
    tempRoots.push(root);
    const reader = new ZavorthControlDashboardAssetReader({ projectRoot: root });
    const script = reader.read('script');

    expect(script.indexOf('requestControlSession')).toBeGreaterThanOrEqual(0);
    expect(script.indexOf('requestControlSession')).toBeLessThan(script.indexOf('addAttachmentFiles'));
  });

  it('reports missing assets as empty text instead of throwing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-control-empty-'));
    tempRoots.push(root);
    const reader = new ZavorthControlDashboardAssetReader({ projectRoot: root });

    expect(reader.hasDashboardShell()).toBe(false);
    expect(reader.read('html')).toBe('');
    expect(reader.read('script')).toBe('');
    expect(reader.read('styles')).toBe('');
  });

  it('uses the injected filesystem seams when they are provided', () => {
    const readFileSync = jest.fn(() => 'seam-content');
    const reader = new ZavorthControlDashboardAssetReader({
      projectRoot: REPOSITORY_ROOT,
      existsSync: () => true,
      readdirSync: () => ['seam.css'],
      readFileSync: readFileSync as unknown as (target: string, encoding: BufferEncoding) => string,
    });

    expect(reader.read('styles')).toBe('seam-content');
    expect(readFileSync).toHaveBeenCalled();
  });
});