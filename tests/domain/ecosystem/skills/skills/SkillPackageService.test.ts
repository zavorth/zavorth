/**
 * Skill package service and toolset contracts.
 *
 * Every skill root enumerates as one namespace with duplicates surfaced by
 * name. Every mutation — edit, enable, disable, promote, rollback — is
 * refused without an explicit review and records a revision carrying
 * hashes, author, note, diff summary, and the exact previous content for
 * restoration. The declarative UPC view exposes each skill as a package
 * that validates against the universal contract.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SkillPackageService } from '../../../../../src/domain/ecosystem/skills/skills/SkillPackageService.js';
import { SkillsListTool, SkillsViewTool, SkillsManageTool } from '../../../../../src/domain/ecosystem/tools/SkillsToolset.js';
import { ZavorthPackageManifestValidator } from '../../../../../src/contracts/package/ZavorthPackageManifestValidator.js';

const WRITER_SKILL_MD = [
  '---',
  'name: writer',
  'description: Drafts and revises documents.',
  'version: 1.0.0',
  '---',
  '',
  '# Writer',
  '',
  'Drafts documents with structure.',
].join('\n');

const RESEARCH_SKILL_MD = [
  '---',
  'name: researcher',
  'description: Researches topics.',
  'version: 0.4.0',
  '---',
  '',
  '# Researcher',
  '',
  'Researches topics with sources.',
].join('\n');

function makeService(): { service: SkillPackageService; skillsRoot: string; libraryRoot: string; cleanup: () => void } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-packages-'));
  const skillsRoot = path.join(base, 'skills');
  const libraryRoot = path.join(base, 'skill-library');
  const stateDir = path.join(base, 'state');

  fs.mkdirSync(path.join(skillsRoot, 'writer'), { recursive: true });
  fs.writeFileSync(path.join(skillsRoot, 'writer', 'SKILL.md'), WRITER_SKILL_MD, 'utf-8');
  fs.mkdirSync(path.join(libraryRoot, 'researcher'), { recursive: true });
  fs.writeFileSync(path.join(libraryRoot, 'researcher', 'SKILL.md'), RESEARCH_SKILL_MD, 'utf-8');
  fs.mkdirSync(path.join(libraryRoot, 'writer'), { recursive: true });
  fs.writeFileSync(path.join(libraryRoot, 'writer', 'SKILL.md'), WRITER_SKILL_MD, 'utf-8');

  const service = new SkillPackageService({
    skillsRoot,
    libraryRoot,
    stateDir,
    now: () => new Date('2026-09-28T15:00:00.000Z'),
  });
  return { service, skillsRoot, libraryRoot, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

const REVIEW = { author: 'operator', reviewNote: 'Reviewed during the skills unification' };

describe('SkillPackageService unified namespace', () => {
  it('lists skills from every root and flags duplicates by name', () => {
    const { service, cleanup } = makeService();
    try {
      const skills = service.listSkills();
      expect(skills).toHaveLength(3);
      expect(skills.map((skill) => skill.id).sort()).toEqual(['researcher', 'writer', 'writer']);
      const writers = skills.filter((skill) => skill.name === 'writer');
      expect(writers).toHaveLength(2);
      expect(writers.every((skill) => skill.duplicated)).toBe(true);
      expect(skills.find((skill) => skill.name === 'researcher')?.duplicated).toBe(false);
      expect(new Set(skills.map((skill) => skill.root))).toEqual(new Set(['skills', 'skill-library']));
    } finally {
      cleanup();
    }
  });

  it('filters by query across name and description', () => {
    const { service, cleanup } = makeService();
    try {
      expect(service.listSkills('research').map((skill) => skill.id)).toEqual(['researcher']);
      expect(service.listSkills('writer').length).toBe(2);
    } finally {
      cleanup();
    }
  });

  it('reads skill metadata from the frontmatter', () => {
    const { service, cleanup } = makeService();
    try {
      const skill = service.readSkill('researcher');
      expect(skill).not.toBeNull();
      expect(skill?.metadata.name).toBe('researcher');
      expect(skill?.metadata.version).toBe('0.4.0');
      expect(skill?.content).toContain('# Researcher');
    } finally {
      cleanup();
    }
  });
});

describe('SkillPackageService review gate', () => {
  it('refuses every mutation without an explicit review', async () => {
    const { service, cleanup } = makeService();
    try {
      await expect(service.editSkill('researcher', '# Changed\n', { author: '', reviewNote: '' }))
        .rejects.toThrow('require a review');
      await expect(service.editSkill('researcher', '# Changed\n', { author: 'a', reviewNote: '' }))
        .rejects.toThrow('require a review');
      await expect(service.enableSkill('researcher', { author: '', reviewNote: '' }))
        .rejects.toThrow('require a review');
      await expect(service.disableSkill('researcher', { author: 'a', reviewNote: ' ' }))
        .rejects.toThrow('require a review');
      await expect(service.promoteSkill('researcher', { author: '', reviewNote: '' }))
        .rejects.toThrow('require a review');
      await expect(service.rollbackSkill('researcher', { author: '', reviewNote: '' }))
        .rejects.toThrow('require a review');
      expect(service.listRevisions('researcher')).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('records a revision with hashes, author, and snapshot on reviewed edits', async () => {
    const { service, cleanup } = makeService();
    try {
      const revision = await service.editSkill('researcher', RESEARCH_SKILL_MD + '\nExtra line.\n', REVIEW);
      expect(revision.action).toBe('edit');
      expect(revision.author).toBe(REVIEW.author);
      expect(revision.reviewNote).toBe(REVIEW.reviewNote);
      expect(revision.previousHash).not.toBe(revision.currentHash);
      expect(revision.snapshot).toBe(RESEARCH_SKILL_MD);
      expect(revision.diffSummary).toMatch(/\+\d+ -\d+ lines/);
      expect(service.listRevisions('researcher')).toHaveLength(1);
      expect(service.readSkill('researcher')?.content).toContain('Extra line.');
    } finally {
      cleanup();
    }
  });

  it('rolls back the last revision restoring the exact previous content', async () => {
    const { service, cleanup } = makeService();
    try {
      await service.editSkill('researcher', '# Replaced\n', REVIEW);
      expect(service.readSkill('researcher')?.content).toBe('# Replaced\n');

      await service.rollbackSkill('researcher', REVIEW);
      expect(service.readSkill('researcher')?.content).toBe(RESEARCH_SKILL_MD);
      const revisions = service.listRevisions('researcher');
      expect(revisions).toHaveLength(2);
      expect(revisions[1].action).toBe('rollback');
      expect(revisions[1].snapshot).toBe('# Replaced\n');
    } finally {
      cleanup();
    }
  });

  it('flips enabled state with revisions and refuses no-op flips', async () => {
    const { service, cleanup } = makeService();
    try {
      await service.disableSkill('researcher', REVIEW);
      expect(service.listSkills('researcher')[0].enabled).toBe(false);

      await expect(service.disableSkill('researcher', REVIEW)).rejects.toThrow('already disabled');

      await service.enableSkill('researcher', REVIEW);
      expect(service.listSkills('researcher')[0].enabled).toBe(true);
      expect(service.listRevisions('researcher').map((r) => r.action)).toEqual(['disable', 'enable']);
    } finally {
      cleanup();
    }
  });

  it('promotes a library skill to the curated root and refuses double promotion', async () => {
    const { service, skillsRoot, cleanup } = makeService();
    try {
      const revision = await service.promoteSkill('researcher', REVIEW);
      expect(revision.action).toBe('promote');
      expect(fs.existsSync(path.join(skillsRoot, 'researcher', 'SKILL.md'))).toBe(true);
      expect(service.readSkill('researcher')?.metadata.name).toBe('researcher');

      await expect(service.promoteSkill('researcher', REVIEW)).rejects.toThrow('curated root');
    } finally {
      cleanup();
    }
  });

  it('refuses edits that produce no content change', async () => {
    const { service, cleanup } = makeService();
    try {
      await expect(service.editSkill('researcher', RESEARCH_SKILL_MD, REVIEW))
        .rejects.toThrow('no content change');
    } finally {
      cleanup();
    }
  });

  it('exposes the declarative UPC package view and it validates', () => {
    const { service, cleanup } = makeService();
    try {
      const packageView = service.buildUpcSkillPackage('researcher');
      expect(packageView).not.toBeNull();
      expect(packageView?.kind).toBe('skill');
      expect(packageView?.skill?.document).toBe('SKILL.md');
      expect(packageView?.source.digest).toHaveLength(64);

      const validation = ZavorthPackageManifestValidator.validate(packageView);
      expect(validation.valid).toBe(true);
      expect(validation.manifest?.kinds).toEqual(['skill']);
    } finally {
      cleanup();
    }
  });
});

describe('Skills toolset', () => {
  it('lists the unified namespace through the skills_list tool', async () => {
    const { service, cleanup } = makeService();
    try {
      const tool = new SkillsListTool({ service });
      const result = JSON.parse(await tool.execute({})) as {
        count: number;
        skills: Array<{ name: string; duplicated: boolean }>;
      };
      expect(result.count).toBe(3);
      expect(result.skills.filter((skill) => skill.name === 'writer').length).toBe(2);
    } finally {
      cleanup();
    }
  });

  it('views one skill with content, revisions, and package view', async () => {
    const { service, cleanup } = makeService();
    try {
      const tool = new SkillsViewTool({ service });
      const result = JSON.parse(await tool.execute({ id: 'researcher' })) as {
        metadata: { name: string };
        content: string;
        revisions: number;
        package: { kind: string };
      };
      expect(result.metadata.name).toBe('researcher');
      expect(result.content).toContain('# Researcher');
      expect(result.revisions).toBe(0);
      expect(result.package.kind).toBe('skill');
    } finally {
      cleanup();
    }
  });

  it('manages mutations through the skills_manage tool with the same review gate', async () => {
    const { service, cleanup } = makeService();
    try {
      const tool = new SkillsManageTool({ service });

      const refused = JSON.parse(
        await tool.execute({ action: 'edit', id: 'researcher', content: '# No review\n' }),
      ) as { error: string };
      expect(refused.error).toContain('require a review');

      const applied = JSON.parse(
        await tool.execute({
          action: 'edit',
          id: 'researcher',
          content: RESEARCH_SKILL_MD + '\nTool edit line.\n',
          author: REVIEW.author,
          reviewNote: REVIEW.reviewNote,
        }),
      ) as { mutated: string; action: string; revision: { revisionId: string } };
      expect(applied.mutated).toBe('researcher');
      expect(applied.revision.revisionId).toMatch(/^rev-/);

      const revisions = JSON.parse(await tool.execute({ action: 'revisions', id: 'researcher' })) as {
        count: number;
      };
      expect(revisions.count).toBe(1);
    } finally {
      cleanup();
    }
  });
});
