import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthOperationalStateDbService } from '../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.ts';
import { SkillLifecycleCuratorService } from '../../../src/domain/ecosystem/skills/skills/SkillLifecycleCuratorService.ts';
import {
  ExternalHarnessTurnRouter,
  parseExternalHarnessDirective,
} from '../../../src/domain/execution/application/ExternalHarnessTurnRouter.ts';

describe('Wave 3 — Continuous Intelligence & Session Tree', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('persists parent_message_id and builds a branching message tree per session', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tree-db-'));
    tempDirs.push(tmpDir);

    const db = new ZavorthOperationalStateDbService({
      dbPath: path.join(tmpDir, 'state.sqlite'),
    });

    try {
      db.appendSessionMessage({
        sessionId: 'sess-tree',
        messageId: 'm1',
        role: 'user',
        content: 'Initial architecture question',
      });
      db.appendSessionMessage({
        sessionId: 'sess-tree',
        messageId: 'm2',
        role: 'assistant',
        content: 'Option A answer',
      });
      // Explicit branch from m1
      db.appendSessionMessage({
        sessionId: 'sess-tree',
        messageId: 'm3',
        parentMessageId: 'm1',
        role: 'assistant',
        content: 'Option B branched answer',
      });

      const tree = db.getSessionMessageTree('sess-tree');
      expect(tree).toHaveLength(1);
      expect(tree[0]?.id).toBe('m1');
      expect(tree[0]?.children.map((c) => c.id)).toEqual(['m2', 'm3']);
    } finally {
      db.close();
    }
  });

  it('synthesizes a draft skill automatically for complex sessions and skips short or duplicate ones', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-curator-'));
    tempDirs.push(tmpDir);

    const curator = new SkillLifecycleCuratorService({ projectRoot: tmpDir });

    // Too short -> skipped
    const skipped = curator.synthesizeDraftFromSession({
      id: 'short-1',
      title: 'Quick hello',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'assistant', content: 'Hello!' },
      ],
    });
    expect(skipped).toBeNull();

    // Complex 6-turn session -> drafts SKILL.md
    const complexSession = {
      id: 'complex-1',
      title: 'Refactor SQLite WAL Migration',
      messages: [
        { role: 'user', content: 'Investigate SQLite WAL locking on Windows' },
        { role: 'assistant', content: 'Checked busy_timeout and pragma settings' },
        { role: 'user', content: 'Add parent_message_id column safely' },
        { role: 'assistant', content: 'Added PRAGMA table_info check before ALTER TABLE' },
        { role: 'user', content: 'Verify with unit tests' },
        { role: 'assistant', content: 'All migration and tree tests pass' },
      ],
    };

    const drafted = curator.synthesizeDraftFromSession(complexSession);
    expect(drafted?.success).toBe(true);
    expect(drafted?.skillManifestPath).toBeTruthy();
    expect(fs.existsSync(drafted!.skillManifestPath)).toBe(true);

    const manifest = fs.readFileSync(drafted!.skillManifestPath, 'utf8');
    expect(manifest).toContain('Refactor SQLite WAL Migration');
    expect(manifest).toContain('Investigate SQLite WAL locking on Windows');

    // Second call is idempotent (does not overwrite)
    const duplicate = curator.synthesizeDraftFromSession(complexSession);
    expect(duplicate).toBeNull();
  });

  it('routes mid-thread external harness directives through ExternalHarnessTurnRouter', async () => {
    expect(parseExternalHarnessDirective('[harness:codex] Fix race condition')).toEqual({
      harnessId: 'codex',
      cleanPrompt: 'Fix race condition',
    });

    const dispatched: Array<{ harnessId: string; prompt: string }> = [];
    const router = new ExternalHarnessTurnRouter({
      dispatch: async (input) => {
        dispatched.push({ harnessId: input.harnessId, prompt: input.prompt });
        return { ok: true, harnessId: input.harnessId, output: 'Patched via external harness' };
      },
    });

    const nativeSkip = await router.tryRoute({ prompt: 'Normal turn' });
    expect(nativeSkip).toBeNull();

    const routed = await router.tryRoute({ prompt: '[harness:codex] Fix race condition', sessionId: 's1' });
    expect(routed?.ok).toBe(true);
    expect(routed?.output).toBe('Patched via external harness');
    expect(dispatched).toEqual([{ harnessId: 'codex', prompt: 'Fix race condition' }]);
  });
});
