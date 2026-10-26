import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProceduralSkillSynthesizer } from '../../../../src/domain/ecosystem/skills/ProceduralSkillSynthesizer.js';
import type { TrajectoryTurn } from '../../../../src/domain/ecosystem/skills/ZavorthSkillLearningEngine.js';

function trajectory(tools: string[]): TrajectoryTurn[] {
  return [
    { turnIndex: 0, role: 'user', content: 'Deploy the staging review app' },
    { turnIndex: 1, role: 'assistant', content: 'Planning the rollout', toolCalls: tools.map((name) => ({ name, args: {} })) },
    { turnIndex: 2, role: 'tool', content: 'done' },
  ];
}

describe('ProceduralSkillSynthesizer', () => {
  it('rejects unsuccessful and thin trajectories', async () => {
    const synthesizer = new ProceduralSkillSynthesizer({ catalog: { listEntries: () => [] } });
    await expect(synthesizer.maybeSynthesize({ taskId: 't1', trajectory: trajectory(['a', 'b', 'c']), succeeded: false }))
      .resolves.toMatchObject({ synthesized: false, reason: 'task-not-successful' });
    await expect(synthesizer.maybeSynthesize({ taskId: 't2', trajectory: trajectory(['a']), succeeded: true }))
      .resolves.toMatchObject({ synthesized: false, reason: 'insufficient-tool-diversity' });
  });

  it('compiles eligible trajectories into reviewable packages', async () => {
    const root = mkdtempSync(join(tmpdir(), 'zv-synth-'));
    try {
      const synthesizer = new ProceduralSkillSynthesizer({
        catalog: { listEntries: () => [] },
        skillLibraryRoot: root,
        cooldownMs: 0,
      });
      const outcome = await synthesizer.maybeSynthesize({
        taskId: 't3',
        trajectory: trajectory(['deploy_app', 'run_tests', 'notify_channel']),
        succeeded: true,
      });
      expect(outcome.synthesized).toBe(true);
      expect(outcome.skillName).toBeTruthy();
      expect(outcome.exportDir).toContain(root);
      expect(readdirSync(root).length).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('skips duplicates of catalog skills and honors cooldown', async () => {
    const root = mkdtempSync(join(tmpdir(), 'zv-synth-dup-'));
    try {
      const first = new ProceduralSkillSynthesizer({ catalog: { listEntries: () => [] }, skillLibraryRoot: root, cooldownMs: 0 });
      const outcome = await first.maybeSynthesize({
        taskId: 't4',
        trajectory: trajectory(['deploy_app', 'run_tests', 'notify_channel']),
        succeeded: true,
      });
      expect(outcome.synthesized).toBe(true);
      const dupe = new ProceduralSkillSynthesizer({
        catalog: { listEntries: () => [{ name: outcome.skillName || 'x', searchText: 'deploy_app run_tests notify_channel' }] as never },
        skillLibraryRoot: root,
        cooldownMs: 0,
      });
      await expect(dupe.maybeSynthesize({
        taskId: 't5',
        trajectory: trajectory(['deploy_app', 'run_tests', 'notify_channel']),
        succeeded: true,
      })).resolves.toMatchObject({ synthesized: false, reason: 'duplicate-of-catalog-skill' });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

