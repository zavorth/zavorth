import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BotManageTool } from '../../../../src/domain/ecosystem/tools/BotManageTool.js';

describe('BotManageTool', () => {
  const tempDirs: string[] = [];

  function createTempBotDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-bot-manage-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('creates, inspects, updates identity, lists, and deletes a persistent bot', async () => {
    const storageDir = createTempBotDir();
    const tool = new BotManageTool({ storageDir });

    const createRes = JSON.parse(
      await tool.execute({
        action: 'create',
        name: 'Security Reviewer',
        role: 'Zero-trust code and boundary auditor',
        systemPrompt: 'Inspect every boundary for validation and secret leaks.',
        isolationMode: 'temp-worktree',
        posture: { caution: 0.9, directness: 0.85 },
      }),
    ) as { ok: boolean; bot: { id: string; name: string; role: string; isolationMode: string } };

    expect(createRes.ok).toBe(true);
    expect(createRes.bot.id).toBe('security-reviewer');
    expect(createRes.bot.name).toBe('Security Reviewer');
    expect(createRes.bot.isolationMode).toBe('temp-worktree');

    const persistedPath = path.join(storageDir, 'security-reviewer', 'persona.json');
    expect(fs.existsSync(persistedPath)).toBe(true);

    const updateRes = JSON.parse(
      await tool.execute({
        action: 'edit_identity',
        agentId: 'security-reviewer',
        role: 'Principal Security Architect',
        systemPrompt: 'Audit architecture, crypto, and IPC boundaries.',
      }),
    ) as { ok: boolean; bot: { role: string; systemPrompt: string } };

    expect(updateRes.ok).toBe(true);
    expect(updateRes.bot.role).toBe('Principal Security Architect');
    expect(updateRes.bot.systemPrompt).toContain('IPC boundaries');

    const inspectRes = JSON.parse(
      await tool.execute({ action: 'inspect', agentId: 'security-reviewer' }),
    ) as { ok: boolean; bot: { id: string; role: string } };
    expect(inspectRes.ok).toBe(true);
    expect(inspectRes.bot.role).toBe('Principal Security Architect');

    const listRes = JSON.parse(await tool.execute({ action: 'list' })) as {
      ok: boolean;
      bots: Array<{ id: string }>;
    };
    expect(listRes.ok).toBe(true);
    expect(listRes.bots.some((b) => b.id === 'security-reviewer')).toBe(true);

    const deleteRes = JSON.parse(
      await tool.execute({ action: 'delete', agentId: 'security-reviewer' }),
    ) as { ok: boolean; deletedId: string };
    expect(deleteRes.ok).toBe(true);
    expect(deleteRes.deletedId).toBe('security-reviewer');
    expect(fs.existsSync(persistedPath)).toBe(false);
  });

  it('returns structured validation error when action or required fields are invalid', async () => {
    const storageDir = createTempBotDir();
    const tool = new BotManageTool({ storageDir });

    const invalidCreate = JSON.parse(
      await tool.execute({ action: 'create' }),
    ) as { ok: boolean; error: string };
    expect(invalidCreate.ok).toBe(false);
    expect(invalidCreate.error).toContain('name is required');

    const invalidAction = JSON.parse(
      await tool.execute({ action: 'unknown_action' }),
    ) as { ok: boolean; error: string };
    expect(invalidAction.ok).toBe(false);
    expect(invalidAction.error).toContain('Invalid bot_manage arguments');
  });
});
