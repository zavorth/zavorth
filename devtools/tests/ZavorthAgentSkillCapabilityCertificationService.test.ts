import fs from 'fs';
import os from 'os';
import path from 'path';
import { ZavorthAgentSkillCapabilityCertificationService } from '../services/ZavorthAgentSkillCapabilityCertificationService.js';

describe('ZavorthAgentSkillCapabilityCertificationService Certification matrix', () => {
  it('certifies subagent and skill capability through safe mocked flows', async () => {
    const fixture = createFixture();
    try {
      const snapshot = await new ZavorthAgentSkillCapabilityCertificationService({
        now: () => new Date('2026-05-10T14:30:00.000Z'),
        subagentRuntime: {
          execute: async () => ({
            status: 'completed' as const,
            runId: 'mock-run',
            summary: { liveRuns: 1 },
          } as never),
        },
        naturalRouter: {
          plan: async (planInput) => ({
            status: 'ready' as const,
            action: planInput.text.includes('ask one agent') ? ('subagents.spawn' as const) : ('skills.use' as const),
            confidence: 0.95,
            primaryAction: planInput.text.includes('ask one agent') ? 'spawn_subagents' : 'use_skill',
            surfaceCommands: Array(10).fill({ command: '/cmd', description: 'test' }),
            execution: {
              subagentRuntime: {
                summary: { liveRuns: 1 },
              },
            },
          } as never),
        },
      }).buildSnapshot({
        sources: [{ sourcePath: fixture.source }],
      });

      expect(snapshot.status).toBe('passed');
      expect(snapshot.summary.safeMocksUsed).toBe(true);
      expect(snapshot.summary.workspaceMutationPerformed).toBe(false);
      expect(snapshot.matrix.map((entry) => entry.id)).toEqual(expect.arrayContaining([
        'explicit_spawn',
        'natural_skills',
        'large_absorption',
        'policy_broker_everywhere',
      ]));
      expect(snapshot.matrix.every((entry) => entry.status === 'passed')).toBe(true);
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  });
});

function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-agent-skill-capability-test-'));
  const source = path.join(root, 'source');
  const skill = path.join(source, 'safe-capability-skill');
  fs.mkdirSync(path.join(skill, 'references'), { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), [
    '---',
    'name: safe-capability-skill',
    'description: Safe capability fixture skill.',
    'license: MIT',
    '---',
    '',
    '# Safe Capability Skill',
    '',
    'Summarize local notes.',
  ].join('\n'), 'utf8');
  fs.writeFileSync(path.join(skill, 'references', 'notes.md'), '# Notes\n\nCapability fixture.\n', 'utf8');
  return { root, source };
}

