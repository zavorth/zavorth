import { readFileSync } from 'fs';
import { join, resolve } from 'path';


const rootDir = resolve(__dirname, '../../../');

describe('ZavorthControl XSS hardening', () => {
  it('keeps active SVG artifacts out of visual preview object URLs', () => {
    const interactionRoutes = readFileSync(
      join(rootDir, 'src/domain/surface/presentation/web-app/WebAppRuntimeInteractionRouteService.ts'),
      'utf8',
    );

    expect(interactionRoutes).toContain("if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension)) return 'image';");
    expect(interactionRoutes).not.toContain("['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg']");
  });
});
