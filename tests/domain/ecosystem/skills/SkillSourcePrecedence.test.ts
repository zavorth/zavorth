import fs from 'fs';
import os from 'os';
import path from 'path';
import { CanonicalSkillLoader } from '../../../../src/domain/ecosystem/skills/CanonicalSkillLoader.js';
import { SkillSourceRegistryService } from '../../../../src/domain/ecosystem/infrastructure/skills/SkillSourceRegistryService.js';
import { SkillTrustPolicyService } from '../../../../src/domain/ecosystem/infrastructure/skills/SkillTrustPolicyService.js';
import { logger } from '../../../../src/logger.js';

function writeSkill(skillDir: string, name: string, description: string, body: string): void {
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`,
    'utf8',
  );
}

function writeTwoDrawerConfig(root: string, order: 'trusted-first' | 'review-first'): void {
  const trusted = {
    id: 'drawer-trusted',
    label: 'Trusted drawer',
    kind: 'workspace',
    trust: 'trusted',
    enabled: true,
    ingestionMode: 'local-scan',
    path: 'drawers/trusted',
  };
  const review = {
    id: 'drawer-review',
    label: 'Review drawer',
    kind: 'workspace',
    trust: 'review',
    enabled: true,
    ingestionMode: 'local-scan',
    path: 'drawers/review',
  };
  fs.writeFileSync(
    path.join(root, 'config', 'skill-sources.json'),
    JSON.stringify({
      version: 1,
      sources: order === 'trusted-first' ? [trusted, review] : [review, trusted],
    }, null, 2),
    'utf8',
  );
  fs.writeFileSync(
    path.join(root, 'config', 'skill-allowlist.json'),
    JSON.stringify({
      version: 1,
      defaultPolicy: 'deny',
      allowedSourceIds: ['drawer-trusted', 'drawer-review'],
      rules: [
        { sourceId: 'drawer-trusted', mode: 'all' },
        { sourceId: 'drawer-review', mode: 'all' },
      ],
    }, null, 2),
    'utf8',
  );
}

function buildLoader(root: string): CanonicalSkillLoader {
  return new CanonicalSkillLoader({
    sourceRegistryService: new SkillSourceRegistryService({
      projectRoot: root,
      configFile: path.join(root, 'config', 'skill-sources.json'),
    }),
    skillTrustPolicyService: new SkillTrustPolicyService({
      projectRoot: root,
      policyFile: path.join(root, 'config', 'skill-allowlist.json'),
    }),
  });
}

describe('Skill source precedence and shadow protection', () => {
  let workspaceRoot: string;

  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-skill-precedence-'));
    fs.mkdirSync(path.join(workspaceRoot, 'config'), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, 'drawers', 'trusted'), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, 'drawers', 'review'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it('resolves a conflicting name in favor of the trusted drawer and logs the shadow', () => {
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'trusted', 'shared-skill'),
      'Shared Skill',
      'Trusted version of the shared skill.',
      '# Shared Skill\n\nTrusted instructions.',
    );
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'review', 'shared-skill'),
      'Shared Skill',
      'Review version of the shared skill.',
      '# Shared Skill\n\nReview instructions.',
    );
    writeTwoDrawerConfig(workspaceRoot, 'trusted-first');
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    const skills = buildLoader(workspaceRoot).loadAll({ quiet: false });
    const found = skills.find((skill) => skill.name === 'shared-skill');

    expect(skills).toHaveLength(1);
    expect(found?.sourceId).toBe('drawer-trusted');
    expect(warnSpy.mock.calls.map((call) => String(call[0])).some((message) =>
      message.includes('Skill shadowed: shared-skill')
      && message.includes('drawer-trusted')
      && message.includes('drawer-review'))).toBe(true);

    warnSpy.mockRestore();
  });

  it('keeps the trusted winner even when the review drawer is declared first', () => {
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'trusted', 'shared-skill'),
      'Shared Skill',
      'Trusted version of the shared skill.',
      '# Shared Skill\n\nTrusted instructions.',
    );
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'review', 'shared-skill'),
      'Shared Skill',
      'Review version of the shared skill.',
      '# Shared Skill\n\nReview instructions.',
    );
    writeTwoDrawerConfig(workspaceRoot, 'review-first');
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    const skills = buildLoader(workspaceRoot).loadAll({ quiet: true });

    expect(skills.find((skill) => skill.name === 'shared-skill')?.sourceId).toBe('drawer-trusted');

    warnSpy.mockRestore();
  });

  it('deduplicates identical copies across drawers without a shadow warning', () => {
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'trusted', 'shared-skill'),
      'Shared Skill',
      'Trusted version of the shared skill.',
      '# Shared Skill\n\nIdentical instructions.',
    );
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'review', 'shared-skill'),
      'Shared Skill',
      'Trusted version of the shared skill.',
      '# Shared Skill\n\nIdentical instructions.',
    );
    writeTwoDrawerConfig(workspaceRoot, 'trusted-first');
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    const infoSpy = jest.spyOn(logger, 'info').mockImplementation(() => {});

    const skills = buildLoader(workspaceRoot).loadAll({ quiet: false });

    expect(skills).toHaveLength(1);
    expect(warnSpy.mock.calls.map((call) => String(call[0])).some((message) =>
      message.includes('Skill shadowed'))).toBe(false);
    expect(infoSpy.mock.calls.map((call) => String(call[0])).some((message) =>
      message.includes('Skill duplicate ignored: shared-skill'))).toBe(true);

    warnSpy.mockRestore();
    infoSpy.mockRestore();
  });

  it('loads every drawer as one catalog when names do not collide', () => {
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'trusted', 'workshop-skill'),
      'Workshop Skill',
      'Skill authored in the trusted workshop drawer.',
      '# Workshop Skill\n\nWorkshop instructions.',
    );
    writeSkill(
      path.join(workspaceRoot, 'drawers', 'review', 'pack-skill'),
      'Pack Skill',
      'Skill shipped by the review-trust product pack.',
      '# Pack Skill\n\nPack instructions.',
    );
    writeTwoDrawerConfig(workspaceRoot, 'review-first');

    const skills = buildLoader(workspaceRoot).loadAll({ quiet: true });

    expect(skills.map((skill) => skill.name).sort()).toEqual(['pack-skill', 'workshop-skill']);
    expect(skills.find((skill) => skill.name === 'workshop-skill')?.sourceId).toBe('drawer-trusted');
    expect(skills.find((skill) => skill.name === 'pack-skill')?.sourceId).toBe('drawer-review');
  });
});
