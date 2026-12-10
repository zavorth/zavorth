import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  loadYamlBootOverlay,
  mergeOverlayIntoEnv,
} from '../../src/bootstrap/composition/yamlBootOverlay.js';
import { PluginCatalogService } from '../../src/domain/ecosystem/plugins/PluginCatalogService.js';
import { SkillCatalogService } from '../../src/domain/ecosystem/skills/SkillCatalogService.js';

describe('Onda F5 & F6: YAML Boot Overlay, Browser TUI, Unified Catalog & Legacy Readiness', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads declarative zavorth.yml boot overlay and merges defaults without overwriting explicit env', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f5-yaml-'));
    tempDirs.push(tmpDir);
    fs.writeFileSync(
      path.join(tmpDir, 'zavorth.yml'),
      [
        'version: 2',
        'env:',
        '  ZAVORTH_BOOT_PROFILE: declarative',
        '  ZAVORTH_OVERRIDE_TEST: from-yaml',
        'plugins:',
        '  enabled:',
        '    - core-tools',
      ].join('\n'),
      'utf8',
    );

    const { filePath, overlay } = loadYamlBootOverlay(tmpDir);
    expect(filePath).toContain('zavorth.yml');
    expect(overlay.plugins?.enabled).toEqual(['core-tools']);

    const merged = mergeOverlayIntoEnv(
      { ZAVORTH_OVERRIDE_TEST: 'explicit-env' },
      overlay,
    );
    expect(merged.ZAVORTH_BOOT_PROFILE).toBe('declarative');
    expect(merged.ZAVORTH_OVERRIDE_TEST).toBe('explicit-env');
  });

  it('unifies curated JSON plugins and plugin-catalog/*.yaml entries', () => {
    const service = new PluginCatalogService({ projectRoot: process.cwd() });
    const unified = service.readUnified();
    expect(unified.entries.length).toBeGreaterThanOrEqual(5);
  });

  it('indexes and searches skill-library SKILL.md catalog', () => {
    const skillCatalog = new SkillCatalogService();
    const all = skillCatalog.listEntries();
    expect(all.length).toBeGreaterThan(50);
    const first = all[0]!;
    const filtered = skillCatalog.search(first.name);
    expect(filtered.some((entry) => entry.name === first.name)).toBe(true);
  });

  it('enables TerminalPane browser remote TUI without blocking non-Electron', () => {
    const terminalPanePath = path.resolve(
      process.cwd(),
      'apps/zavorth-desktop/src/presentation/zones/workspace/TerminalPane.tsx',
    );
    const source = fs.readFileSync(terminalPanePath, 'utf8');
    expect(source).not.toContain('if (!desktopBridge.isElectron) return;');
    expect(source).toContain('startRemoteGatewaySession(term, tabId)');
  });
});
