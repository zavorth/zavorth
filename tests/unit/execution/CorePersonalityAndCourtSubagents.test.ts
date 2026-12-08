import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadCorePersonalityPrompt } from '../../../src/domain/execution/application/CorePersonalityPromptLoader';
import { PersonaDiskStore } from '../../../src/infrastructure/personas/PersonaDiskStore';

describe('Core Personality (SOUL.md/IDENTITY.md) and Native Court/Prosecutor Subagents', () => {
  it('loads IDENTITY.md and SOUL.md from workspace root and prefers .zavorth/profile override', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-soul-test-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'IDENTITY.md'), 'Primary name: Zavorth', 'utf8');
      fs.writeFileSync(path.join(tmpDir, 'SOUL.md'), 'Zero sycophancy. Interrogate weak premises.', 'utf8');

      const fromRoot = loadCorePersonalityPrompt({ projectRoot: tmpDir });
      expect(fromRoot).toContain('<zavorth_identity>');
      expect(fromRoot).toContain('Primary name: Zavorth');
      expect(fromRoot).toContain('<zavorth_soul>');
      expect(fromRoot).toContain('Zero sycophancy');

      const profileDir = path.join(tmpDir, '.zavorth', 'profile');
      fs.mkdirSync(profileDir, { recursive: true });
      fs.writeFileSync(path.join(profileDir, 'soul.md'), 'Custom calibrated soul.', 'utf8');

      const fromProfile = loadCorePersonalityPrompt({ projectRoot: tmpDir });
      expect(fromProfile).toContain('Custom calibrated soul.');
      expect(fromProfile).not.toContain('Zero sycophancy');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('seeds unprivileged native prosecutor and council subagent personas by default', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-personas-test-'));
    try {
      const store = new PersonaDiskStore({
        personasDir: path.join(tmpDir, 'personas'),
        legacyBotsDir: path.join(tmpDir, 'bots'),
        autoSeed: true,
      });
      await store.initialize();
      const personas = await store.list();
      const ids = personas.map((p) => p.id);
      expect(ids).toContain('prosecutor');
      expect(ids).toContain('council');

      const prosecutor = personas.find((p) => p.id === 'prosecutor')!;
      expect(prosecutor.allowedTools).toEqual(['read_file', 'grep_search']);

      const council = personas.find((p) => p.id === 'council')!;
      expect(council.allowedTools).toEqual(['read_file', 'grep_search', 'zavorth_delegate']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
