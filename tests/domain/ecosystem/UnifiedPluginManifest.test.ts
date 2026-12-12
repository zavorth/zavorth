import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseUnifiedPluginManifest,
  ZAVORTH_PLUGIN_SCHEMA_VERSION,
} from '../../../src/domain/ecosystem/plugins/ZavorthPluginManifestContract.ts';
import { ZavorthForgeTool } from '../../../src/domain/ecosystem/tools/ZavorthForgeTool.ts';

describe('Phase 1 — Unified Plugin Manifest & Zavorth Forge Alignment', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('normalizes unified manifests and legacy desktopSlot manifests into one strict contract', () => {
    const legacy = parseUnifiedPluginManifest({
      id: 'status-pill',
      name: 'Status Pill',
      description: 'Legacy forged plugin',
      desktopSlot: 'titlebar-right',
    });

    expect(legacy).not.toBeNull();
    expect(legacy?.schemaVersion).toBe(ZAVORTH_PLUGIN_SCHEMA_VERSION);
    expect(legacy?.desktop?.slots).toEqual([
      { id: 'status-pill:titlebar-right', slot: 'titlebar-right', label: 'Status Pill' },
    ]);

    expect(parseUnifiedPluginManifest(null)).toBeNull();
    expect(parseUnifiedPluginManifest({})).toBeNull();
  });

  it('forges a unified desktop UI plugin with slot, custom tab, and ui.html and rolls back atomically', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-forge-p1-'));
    tempDirs.push(root);

    const tool = new ZavorthForgeTool({ projectRoot: root });
    const raw = await tool.execute({
      action: 'forge_plugin',
      slug: 'metrics-deck',
      description: 'Live release metrics dashboard',
      slot: 'titlebar-right',
      tabTitle: 'Metrics Deck',
      uiHtml: '<!doctype html><html><body><h1>Metrics</h1></body></html>',
    });
    const forged = JSON.parse(raw) as { ok: boolean; receiptId: string; manifestPath: string; uiEntryPath: string };

    expect(forged.ok).toBe(true);
    expect(forged.manifestPath).toBe('plugins/metrics-deck/zavorth.plugin.json');
    expect(forged.uiEntryPath).toBe('plugins/metrics-deck/ui.html');

    const manifestJson = JSON.parse(fs.readFileSync(path.join(root, forged.manifestPath), 'utf8'));
    const parsed = parseUnifiedPluginManifest(manifestJson);
    expect(parsed?.desktop?.slots).toHaveLength(1);
    expect(parsed?.desktop?.tabs).toHaveLength(1);
    expect(parsed?.desktop?.tabs[0]?.title).toBe('Metrics Deck');

    // Atomic rollback removes both manifest and ui.html
    const rollbackRaw = await tool.execute({ action: 'rollback', receiptId: forged.receiptId });
    const rolledBack = JSON.parse(rollbackRaw) as { ok: boolean };
    expect(rolledBack.ok).toBe(true);
    expect(fs.existsSync(path.join(root, forged.manifestPath))).toBe(false);
    expect(fs.existsSync(path.join(root, forged.uiEntryPath))).toBe(false);
  });
});
