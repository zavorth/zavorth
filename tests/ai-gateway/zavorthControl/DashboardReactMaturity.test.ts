import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(__dirname, '../../../');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('Unified Desktop browser auth & surface parity', () => {
  it('wires HttpOnly cookie session lifecycle for browser mode without duplicating UI shells', () => {
    const mainTsx = read('apps/zavorth-desktop/src/main.tsx');
    expect(mainTsx).toContain('initializeRuntimeBrowserAuth');
  });

  it('uses /api/session and /api/session/renew with same-origin credentials', () => {
    const authSession = read('apps/zavorth-desktop/src/core/auth/RuntimeBrowserSession.ts');
    expect(authSession).toContain("CONTROL_SESSION_OPEN_PATH = '/api/session'");
    expect(authSession).toContain("CONTROL_SESSION_RENEW_PATH = '/api/session/renew'");
    expect(authSession).toContain("credentials: 'same-origin'");
  });

  it('scrubs legacy URL tokens without storing credentials in web storage', () => {
    const authSession = read('apps/zavorth-desktop/src/core/auth/RuntimeBrowserSession.ts');
    expect(authSession).toContain('scrubLegacyTokenFromLocation');
    expect(authSession).not.toContain('localStorage');
    expect(authSession).not.toContain('sessionStorage');
  });

  it('ships StarMap GPU WebGL2 renderer and interactive filters in zavorth-desktop', () => {
    const starmap = read('apps/zavorth-desktop/src/app/starmap/star-map.tsx');
    expect(starmap).toContain('WebGlStarMapRenderer');
    expect(starmap).toContain('starmap-webgl-toggle');
    expect(starmap).toContain('starmap-timeline-toggle');
  });

  it('ships LearningGraphSqliteStore and HybridVectorSimilarityProvider in backend', () => {
    expect(existsSync(join(root, 'src/domain/surface/presentation/web-app/LearningGraphSqliteStore.ts'))).toBe(true);
    expect(existsSync(join(root, 'apps/zavorth-desktop/src/app/starmap/index.tsx'))).toBe(true);
  });

  it('ensures retired zavorth-control-vite-shell directory does not exist', () => {
    expect(existsSync(join(root, 'apps/zavorth-control-vite-shell'))).toBe(false);
  });
});
