import path from 'node:path';
import { governanceRoot, loadGovernanceValidator, readGovernanceConfig } from './schemas.mjs';

export const DESKTOP_JEST_CONFIG = 'apps/zavorth-desktop/jest.desktop.config.cjs';

export function loadDesktopCanary(validator = loadGovernanceValidator()) {
  return readGovernanceConfig('config/test-governance/desktop-canary.json', 'desktopCanary', validator);
}

export function buildDesktopInventory(testFiles, canary, generatedAt, root = governanceRoot) {
  const discovered = [...new Set(testFiles.map((testFile) => {
    const absolute = path.isAbsolute(testFile) ? testFile : path.resolve(root, testFile);
    const relative = path.relative(root, absolute).replace(/\\/g, '/');
    if (relative.startsWith('../') || path.isAbsolute(relative)) {
      throw new Error('Desktop discovery returned a path outside the repository.');
    }
    return relative;
  }))].sort();
  const canaryPaths = [...canary.paths].sort();
  const discoveredSet = new Set(discovered);
  const canarySet = new Set(canaryPaths);
  return {
    schemaVersion: 1,
    kind: 'test-governance.desktop-inventory',
    generatedAt,
    mode: 'advisory',
    owner: canary.owner,
    discovery: { runner: 'jest', config: DESKTOP_JEST_CONFIG, status: 'completed' },
    discoveredCount: discovered.length,
    discovered,
    canaryPaths,
    missingCanaryPaths: canaryPaths.filter((testPath) => !discoveredSet.has(testPath)),
    outsideCanaryPaths: discovered.filter((testPath) => !canarySet.has(testPath)),
    execution: 'not-run',
    playwrightLane: 'apps/zavorth-desktop/e2e',
  };
}
