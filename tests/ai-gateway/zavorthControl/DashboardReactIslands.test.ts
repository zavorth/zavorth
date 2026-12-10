import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(__dirname, '../../../');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('Unified Desktop & Web surface (retired Vite shell)', () => {
  it('serves the unified zavorth-desktop React/Vite workspace via WebConsoleAssetService', () => {
    const assetService = read('src/domain/surface/presentation/web-console/WebConsoleAssetService.ts');
    expect(assetService).toContain("path.resolve(workspaceRoot, 'apps', 'zavorth-desktop', 'dist')");
    expect(assetService).toContain('readZavorthControlShellHtml');
  });

  it('provides Work, Schedule, SwarmRooms, Artifacts, and Settings in WorkspaceShell', () => {
    const shell = read('apps/zavorth-desktop/src/presentation/shell/WorkspaceShell.tsx');
    expect(shell).toContain('UnifiedWorkspace');
    expect(shell).toContain('ScheduleView');
    expect(shell).toContain('SwarmRoomsView');
    expect(shell).toContain('ArtifactsLibraryView');
    expect(shell).toContain('SettingsModal');
  });

  it('mounts the StarMap graph inside ArtifactsLibraryView', () => {
    const artifacts = read('apps/zavorth-desktop/src/presentation/zones/artifacts/ArtifactsLibraryView.tsx');
    expect(artifacts).toContain('StarmapView');
    // Filter tabs are data-driven; the graph tab renders through this prefix.
    expect(artifacts).toContain('artifacts-filter-');
    expect(artifacts).toContain('artifactsFilterStore');
  });

  it('retires apps/zavorth-control-vite-shell completely', () => {
    expect(existsSync(join(root, 'apps/zavorth-control-vite-shell'))).toBe(false);
  });

  it('exposes static asset MIME resolution for bundled fonts and scripts', () => {
    const assetService = read('src/domain/surface/presentation/web-console/WebConsoleAssetService.ts');
    expect(assetService).toContain('.woff2');
    expect(assetService).toContain('.ttf');
    expect(assetService).toContain('application/javascript');
  });
});
