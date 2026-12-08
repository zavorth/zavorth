import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_PLUGIN_HTML_BYTES,
  validatePluginBundleDirectory,
} from '../../../src/domain/ecosystem/plugins/PluginBundleValidator.js';
import {
  ZAVORTH_CREATOR_PRESET_ID,
  buildCreatorModePromptContext,
} from '../../../src/domain/ecosystem/plugins/ZavorthCreatorPreset.js';
import { ZavorthForgeTool } from '../../../src/domain/ecosystem/tools/ZavorthForgeTool.js';
import { getSharedZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-pillar-c-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Pillar C: PluginBundleValidator, Creator Preset & ZavorthForgeTool edit/inspect', () => {
  it('validates clean plugin bundles and rejects traversal, oversized HTML, and unknown permissions', () => {
    const root = createTempDir();

    const validDir = path.join(root, 'valid-widget');
    fs.mkdirSync(validDir, { recursive: true });
    fs.writeFileSync(
      path.join(validDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'valid-widget',
        name: 'Valid Widget',
        version: '1.0.0',
        kind: 'desktop-ui',
        permissions: ['theme.read', 'ui.toast'],
        desktop: {
          htmlEntry: 'ui.html',
          isolation: 'iframe',
        },
      }),
      'utf8'
    );
    fs.writeFileSync(path.join(validDir, 'ui.html'), '<div>Hello Zavorth</div>', 'utf8');

    const validResult = validatePluginBundleDirectory(validDir);
    expect(validResult.valid).toBe(true);
    expect(validResult.issues).toEqual([]);

    const badDir = path.join(root, 'bad-widget');
    fs.mkdirSync(badDir, { recursive: true });
    fs.writeFileSync(
      path.join(badDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'bad-widget',
        name: 'Bad Widget',
        version: '1.0.0',
        kind: 'desktop-ui',
        permissions: ['root.exec'],
        desktop: {
          htmlEntry: '../secret.html',
          isolation: 'iframe',
        },
      }),
      'utf8'
    );

    const badResult = validatePluginBundleDirectory(badDir);
    expect(badResult.valid).toBe(false);
    expect(badResult.issues.map((i) => i.code)).toContain('UNKNOWN_PERMISSION');
    expect(badResult.issues.map((i) => i.code)).toContain('PATH_TRAVERSAL');

    const largeDir = path.join(root, 'large-widget');
    fs.mkdirSync(largeDir, { recursive: true });
    fs.writeFileSync(
      path.join(largeDir, 'zavorth.plugin.json'),
      JSON.stringify({
        schemaVersion: 'zavorth.plugin/1',
        id: 'large-widget',
        name: 'Large Widget',
        version: '1.0.0',
        kind: 'desktop-ui',
        permissions: [],
        desktop: {
          htmlEntry: 'ui.html',
          isolation: 'iframe',
        },
      }),
      'utf8'
    );
    fs.writeFileSync(
      path.join(largeDir, 'ui.html'),
      `<div>${'a'.repeat(MAX_PLUGIN_HTML_BYTES + 128)}</div>`,
      'utf8'
    );

    const largeResult = validatePluginBundleDirectory(largeDir);
    expect(largeResult.valid).toBe(false);
    expect(largeResult.issues.map((i) => i.code)).toContain('HTML_TOO_LARGE');
  });

  it('exposes Creator Mode preset and live SDK capabilities in inspect and prompt builder', async () => {
    const root = createTempDir();
    const tool = new ZavorthForgeTool({ projectRoot: root });

    const inspectRaw = await tool.execute({ action: 'inspect' });
    const inspectData = JSON.parse(inspectRaw) as {
      ok: boolean;
      sdkCapabilities: readonly { method: string; permission: string }[];
      creatorPreset: { presetId: string; supportedActions: readonly string[] };
    };

    expect(inspectData.ok).toBe(true);
    expect(inspectData.creatorPreset.presetId).toBe(ZAVORTH_CREATOR_PRESET_ID);
    expect(inspectData.creatorPreset.supportedActions).toContain('edit_plugin');
    expect(inspectData.sdkCapabilities.some((item) => item.permission === 'theme.read')).toBe(true);

    const prompt = buildCreatorModePromptContext({
      plugins: ['status-pill'],
      skills: ['release-guard'],
    });
    expect(prompt).toContain('Zavorth Forge Creator Mode');
    expect(prompt).toContain('window.zavorth.theme.get()');
    expect(prompt).toContain('status-pill');
    expect(prompt).toContain('release-guard');
  });

  it('supports forge_plugin, inspect_plugin, edit_plugin, and atomic rollback restoring prior files', async () => {
    const root = createTempDir();
    const tool = new ZavorthForgeTool({ projectRoot: root });
    const slug = 'pillar-c-counter';

    const forgeResult = JSON.parse(
      await tool.execute({
        action: 'forge_plugin',
        slug,
        description: 'Initial counter plugin',
        slot: 'titlebar-right',
        tabTitle: 'Counter V1',
        permissions: ['theme.read'],
        uiHtml: '<main>Counter V1</main>',
      })
    ) as { ok: boolean; receiptId: string; updatedExisting: boolean };

    expect(forgeResult.ok).toBe(true);
    expect(forgeResult.updatedExisting).toBe(false);

    const inspectResult = JSON.parse(
      await tool.execute({ action: 'inspect_plugin', slug })
    ) as {
      ok: boolean;
      uiHtml: string;
      validation: { valid: boolean };
      manifest: { description: string; permissions: string[] };
    };

    expect(inspectResult.ok).toBe(true);
    expect(inspectResult.validation.valid).toBe(true);
    expect(inspectResult.uiHtml).toBe('<main>Counter V1</main>');
    expect(inspectResult.manifest.permissions).toEqual(['theme.read']);

    const editResult = JSON.parse(
      await tool.execute({
        action: 'edit_plugin',
        slug,
        description: 'Upgraded counter plugin',
        permissions: ['theme.read', 'storage'],
        uiHtml: '<main>Counter V2</main>',
      })
    ) as { ok: boolean; receiptId: string; updatedExisting: boolean };

    expect(editResult.ok).toBe(true);
    expect(editResult.updatedExisting).toBe(true);

    const afterEditHtml = fs.readFileSync(path.join(root, 'plugins', slug, 'ui.html'), 'utf8');
    expect(afterEditHtml).toBe('<main>Counter V2</main>');

    const kernelManifestAfterEdit = getSharedZavorthPluginKernel().getService<{
      description: string;
      permissions: string[];
    }>(`plugin.manifest.${slug}`);
    expect(kernelManifestAfterEdit?.description).toBe('Upgraded counter plugin');
    expect(kernelManifestAfterEdit?.permissions).toEqual(['theme.read', 'storage']);

    // Roll back the edit_plugin receipt and verify V1 content + kernel state are restored
    const rollbackEdit = JSON.parse(
      await tool.execute({ action: 'rollback', receiptId: editResult.receiptId })
    ) as { ok: boolean; rolledBackReceiptId: string };

    expect(rollbackEdit.ok).toBe(true);
    expect(rollbackEdit.rolledBackReceiptId).toBe(editResult.receiptId);

    const restoredHtml = fs.readFileSync(path.join(root, 'plugins', slug, 'ui.html'), 'utf8');
    expect(restoredHtml).toBe('<main>Counter V1</main>');

    const kernelManifestRestored = getSharedZavorthPluginKernel().getService<{
      description: string;
      permissions: string[];
    }>(`plugin.manifest.${slug}`);
    expect(kernelManifestRestored?.description).toBe('Initial counter plugin');
    expect(kernelManifestRestored?.permissions).toEqual(['theme.read']);

    // Cleanup initial forge receipt
    await tool.execute({ action: 'rollback', receiptId: forgeResult.receiptId });
  });
});
