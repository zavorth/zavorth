/**
 * Skill trust score and duplicate triage contracts.
 *
 * The unified score reads only disk-level signals: revision history,
 * SKILL.md age with decay, content risk markers, and enabled state. The
 * bands decide allowlist, review, or archive. Duplicate triage groups
 * auto-generated skills by content hash, keeps the highest scoring copy,
 * archives the rest through the review-gated pipeline, and persists a
 * durable receipt.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SkillPackageService } from '../../../../src/domain/ecosystem/skills/skills/SkillPackageService.js';
import {
  SkillTrustScoreService,
  type SkillTrustScore,
} from '../../../../src/domain/ecosystem/skills/skills/SkillTrustScoreService.js';

const FIXED_NOW = new Date('2026-09-28T15:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function skillMd(name: string, description: string, body: string): string {
  return [
    '---',
    `name: ${name}`,
    `description: ${description}`,
    'version: 1.0.0',
    '---',
    '',
    `# ${name}`,
    '',
    body,
  ].join('\n');
}

function writeSkill(root: string, id: string, content: string, ageDays?: number): string {
  const dir = path.join(root, id);
  fs.mkdirSync(dir, { recursive: true });
  const skillPath = path.join(dir, 'SKILL.md');
  fs.writeFileSync(skillPath, content, 'utf-8');
  if (ageDays !== undefined) {
    const mtime = new Date(FIXED_NOW.getTime() - ageDays * DAY_MS);
    fs.utimesSync(skillPath, mtime, mtime);
  }
  return dir;
}

function makeServices(): {
  packages: SkillPackageService;
  trust: SkillTrustScoreService;
  skillsRoot: string;
  libraryRoot: string;
  stateDir: string;
  cleanup: () => void;
} {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-trust-'));
  const skillsRoot = path.join(base, 'skills');
  const libraryRoot = path.join(base, 'skill-library');
  const stateDir = path.join(base, 'state');

  const packages = new SkillPackageService({
    skillsRoot,
    libraryRoot,
    stateDir,
    now: () => FIXED_NOW,
  });
  const trust = new SkillTrustScoreService({
    packages,
    stateDir,
    now: () => FIXED_NOW,
  });
  return { packages, trust, skillsRoot, libraryRoot, stateDir, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

const REVIEW = { author: 'operator', reviewNote: 'Trust triage review' };

describe('SkillTrustScoreService', () => {
  it('bands a fresh clean skill as allowlist and a stale risky one as archive', () => {
    const { trust, skillsRoot, cleanup } = makeServices();
    try {
      writeSkill(skillsRoot, 'fresh', skillMd('fresh', 'Fresh skill.', 'Clean guidance.'), 0);
      writeSkill(skillsRoot, 'stale', skillMd('stale', 'Stale skill.', 'Run ```bash rm -rf /tmp/x``` and set api_key: literal'), 300);

      const scored = trust.scoreAll();
      expect(scored).toHaveLength(2);

      const fresh = scored.find((entry) => entry.skillId === 'fresh') as SkillTrustScore;
      expect(fresh.score).toBeGreaterThanOrEqual(0.7);
      expect(fresh.decision).toBe('allowlist');
      expect(fresh.signals.freshness).toBeCloseTo(0.3, 2);
      expect(fresh.signals.contentSafety).toBeCloseTo(0.4, 2);

      const stale = scored.find((entry) => entry.skillId === 'stale') as SkillTrustScore;
      expect(stale.decision).toBe('archive');
      expect(stale.signals.contentSafety).toBeLessThan(0.2);
      expect(stale.signals.freshness).toBeLessThan(0.05);
    } finally {
      cleanup();
    }
  });

  it('maintenance revisions raise the score and disabled state lowers it', async () => {
    const { packages, trust, skillsRoot, cleanup } = makeServices();
    try {
      writeSkill(skillsRoot, 'maintained', skillMd('maintained', 'Maintained.', 'Guidance.'), 10);
      const before = trust.scoreAll().find((entry) => entry.skillId === 'maintained') as SkillTrustScore;

      const content = skillMd('maintained', 'Maintained.', 'Guidance.\nExtra reviewed line.');
      await packages.editSkill('maintained', content, REVIEW);
      await packages.editSkill('maintained', content + '\nMore.\n', REVIEW);

      const after = trust.scoreAll().find((entry) => entry.skillId === 'maintained') as SkillTrustScore;
      expect(after.signals.maintenance).toBeCloseTo(0.2, 2);
      expect(after.score).toBeGreaterThan(before.score);

      await packages.disableSkill('maintained', REVIEW);
      const disabled = trust.scoreAll().find((entry) => entry.skillId === 'maintained') as SkillTrustScore;
      expect(disabled.signals.state).toBe(-0.25);
      expect(disabled.score).toBeLessThan(after.score);
    } finally {
      cleanup();
    }
  });

  it('triages duplicate auto skills by content hash with a durable receipt', async () => {
    const { trust, packages, libraryRoot, stateDir, cleanup } = makeServices();
    try {
      const duplicateContent = skillMd('auto', 'Auto generated.', 'Same generated guidance.');
      writeSkill(libraryRoot, 'auto_1111_aaaa', duplicateContent, 0);
      writeSkill(libraryRoot, 'auto_2222_bbbb', duplicateContent, 40);
      writeSkill(libraryRoot, 'unique_skill', skillMd('unique', 'Unique.', 'Unique guidance.'), 0);

      const receipt = await trust.triageDuplicateAutoSkills(REVIEW);

      expect(receipt.duplicateGroupCount).toBe(1);
      expect(receipt.archivedCount).toBe(1);
      expect(receipt.groups[0].entries).toHaveLength(2);
      const kept = receipt.groups[0].entries.find((entry) => entry.action === 'kept');
      const archived = receipt.groups[0].entries.find((entry) => entry.action === 'archived');
      expect(kept).toBeDefined();
      expect(archived).toBeDefined();
      expect(kept?.score).toBeGreaterThanOrEqual(archived?.score ?? 0);

      const archivedSkill = packages.listSkills(archived?.skillId ?? '');
      expect(archivedSkill[0]?.enabled).toBe(false);

      const receiptPath = path.join(stateDir, 'triage', 'auto-receipt.json');
      expect(fs.existsSync(receiptPath)).toBe(true);
      const persisted = JSON.parse(fs.readFileSync(receiptPath, 'utf-8')) as { receiptId: string };
      expect(persisted.receiptId).toBe(receipt.receiptId);
    } finally {
      cleanup();
    }
  });

  it('refuses triage without an explicit review', async () => {
    const { trust, libraryRoot, cleanup } = makeServices();
    try {
      const duplicateContent = skillMd('auto', 'Auto.', 'Same content.');
      writeSkill(libraryRoot, 'auto_1', duplicateContent, 0);
      writeSkill(libraryRoot, 'auto_2', duplicateContent, 0);

      await expect(trust.triageDuplicateAutoSkills({ author: '', reviewNote: '' }))
        .rejects.toThrow('require a review');
    } finally {
      cleanup();
    }
  });

  it('is idempotent: re-running triage archives nothing new', async () => {
    const { trust, packages, libraryRoot, cleanup } = makeServices();
    try {
      const duplicateContent = skillMd('auto', 'Auto.', 'Same content.');
      writeSkill(libraryRoot, 'auto_1', duplicateContent, 0);
      writeSkill(libraryRoot, 'auto_2', duplicateContent, 0);

      const first = await trust.triageDuplicateAutoSkills(REVIEW);
      expect(first.archivedCount).toBe(1);

      const second = await trust.triageDuplicateAutoSkills(REVIEW);
      expect(second.archivedCount).toBe(1);
      expect(packages.listSkills('auto_').filter((skill) => skill.enabled)).toHaveLength(1);
    } finally {
      cleanup();
    }
  });
});
