import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from '@jest/globals';
import { AgentProfilesAndCliService } from '../../src/domain/ecosystem/AgentProfilesAndCliService.js';

describe('Onda U4: Isolated Agent Profiles, SKILL.md Editor, DM Pairing, CLI Probe & Backtest', () => {
  it('creates, clones, and lists isolated agent profiles with SOUL.md and edits SKILL.md on disk', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-onda-u4-'));
    try {
      const svc = new AgentProfilesAndCliService(tmp, path.join(tmp, 'data'));

      const created = svc.saveIsolatedProfile({
        id: 'research-ops',
        name: 'Research Ops',
        model: 'claude-3-7-sonnet',
        soulMarkdown: '# Research Soul\nVerify every source.',
        skills: ['deep-research'],
        mcps: ['filesystem'],
      });
      expect(created.id).toBe('research-ops');
      expect(svc.listIsolatedProfiles()).toHaveLength(1);

      const cloned = svc.cloneIsolatedProfile('research-ops', 'research-ops-2');
      expect(cloned?.id).toBe('research-ops-2');
      expect(svc.listIsolatedProfiles()).toHaveLength(2);

      const savedSkill = svc.saveSkillMarkdown('weekly-digest', '# Weekly Digest\nSummarize PRs.');
      expect(fs.existsSync(savedSkill.path)).toBe(true);
      expect(svc.readSkillMarkdown('weekly-digest')?.content).toContain('Summarize PRs.');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('persists DM pairing decisions, probes real PATH CLIs, and backtests approval rules', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-onda-u4-pair-'));
    try {
      const svc = new AgentProfilesAndCliService(tmp, path.join(tmp, 'data'));

      svc.upsertDmPairingRequest({
        id: 'pair-1',
        channel: 'telegram',
        senderId: 'tg-99',
        senderLabel: '@alice',
        code: '482910',
        status: 'pending',
      });
      const updated = svc.decideDmPairing('pair-1', 'approved');
      expect(updated[0]?.status).toBe('approved');

      const clis = await svc.probeInstalledClis();
      const nodeCli = clis.find((c) => c.id === 'node');
      expect(nodeCli?.installed).toBe(true);

      const report = svc.backtestApprovalRule({
        allowTools: ['read_file'],
        denyTools: ['rm_rf'],
        history: [{ tool: 'read_file' }, { tool: 'write_file' }, { tool: 'rm_rf' }],
      });
      expect(report).toEqual({
        evaluated: 3,
        wouldAutoApprove: 1,
        wouldAsk: 1,
        wouldDeny: 1,
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
