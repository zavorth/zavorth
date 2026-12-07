import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ZavorthForgeTool } from '../../../src/domain/ecosystem/tools/ZavorthForgeTool.js';

describe('ZavorthForgeTool', () => {
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-forge-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('inspects workspace skills, plugins, and connected meta-tools', async () => {
    const tool = new ZavorthForgeTool({ projectRoot: tempRoot });
    const parsed = JSON.parse(await tool.execute({ action: 'inspect' })) as {
      ok: boolean;
      connectedMetaTools: string[];
      desktopPluginSlots: string[];
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.connectedMetaTools).toContain('selfmod');
    expect(parsed.desktopPluginSlots).toContain('titlebar-right');
  });

  it('forges a real SKILL.md on disk and rolls it back atomically', async () => {
    const tool = new ZavorthForgeTool({ projectRoot: tempRoot });
    const forged = JSON.parse(
      await tool.execute({
        action: 'forge_skill',
        slug: 'deploy-guard',
        description: 'Validates release checks before deploy.',
        instructions: '# Deploy Guard\nRun tests before releasing.',
      }),
    ) as { ok: boolean; receiptId: string; skillPath: string };

    expect(forged.ok).toBe(true);
    const fullPath = path.join(tempRoot, 'skills', 'deploy-guard', 'SKILL.md');
    expect(fs.existsSync(fullPath)).toBe(true);
    expect(fs.readFileSync(fullPath, 'utf8')).toContain('name: deploy-guard');

    const rolled = JSON.parse(
      await tool.execute({ action: 'rollback', receiptId: forged.receiptId }),
    ) as { ok: boolean };
    expect(rolled.ok).toBe(true);
    expect(fs.existsSync(fullPath)).toBe(false);
  });

  it('rejects invalid slugs and path traversal attempts', async () => {
    const tool = new ZavorthForgeTool({ projectRoot: tempRoot });
    const bad = JSON.parse(
      await tool.execute({
        action: 'forge_plugin',
        slug: '../escape',
        description: 'malicious',
      }),
    ) as { ok: boolean; error: string };
    expect(bad.ok).toBe(false);
  });
});
