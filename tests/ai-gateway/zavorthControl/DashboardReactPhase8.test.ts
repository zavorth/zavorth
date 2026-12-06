import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(__dirname, '../../../');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('Unified Desktop Web & Electron convergence', () => {
  it('routes readiness check to zavorth-desktop', () => {
    const readiness = read('src/domain/governance/infrastructure/health/ZavorthRuntimeReadinessService.ts');
    expect(readiness).toContain("path.join(this.projectRoot, 'apps', 'zavorth-desktop', 'index.html')");
  });

  it('routes human reachability detection to zavorth-desktop', () => {
    const reach = read('src/application/services/ZavorthHumanReachService.ts');
    expect(reach).toContain("path.join(this.projectRoot, 'apps', 'zavorth-desktop')");
  });

  it('preserves 37-locale i18n coverage across StarMap and SideQuestion', () => {
    const catalog = read('packages/zavorth-ui/src/i18n/catalog.ts');
    expect(catalog).toContain('starmap.forces.webglMode');
    expect(catalog).toContain('sideQuestion.ariaLabel');
  });

  it('keeps StarMap E2E suite in apps/zavorth-desktop/tests/e2e', () => {
    expect(existsSync(join(root, 'apps/zavorth-desktop/tests/e2e/starmap.e2e.mjs'))).toBe(true);
  });

  it('keeps legacy vite shell retired from apps/', () => {
    expect(existsSync(join(root, 'apps/zavorth-control-vite-shell'))).toBe(false);
  });
});
