import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  projectCognitiveFirewallSkillMap,
} from '../../../../src/domain/ecosystem/skills/CognitiveFirewallSkillProjection.js';
import type { SkillMetadata } from '../../../../src/domain/ecosystem/skills/SkillCatalogContract.js';

function fixtureSkill(name: string, dirPath: string): SkillMetadata {
  return {
    name,
    description: `Fixture skill ${name}.`,
    dirPath,
  } as SkillMetadata;
}

function writeManifest(dir: string, content: unknown): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(content), 'utf8');
}

describe('CognitiveFirewallSkillProjection (F4-3b unified projection)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-fw-projection-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('derives the category map from declared manifest tools and firewall categories', () => {
    const gitDir = path.join(tempDir, 'git-skill');
    writeManifest(gitDir, {
      tools: [{ name: 'git_status' }, { name: 'git_diff' }],
      metadata: { firewall_category: 'versioning' },
    });
    const fsDir = path.join(tempDir, 'fs-skill');
    writeManifest(fsDir, {
      toolDefinitions: [{ name: 'read_file' }],
      metadata: { firewall_category: 'filesystem' },
    });

    const result = projectCognitiveFirewallSkillMap([
      fixtureSkill('git-skill', gitDir),
      fixtureSkill('fs-skill', fsDir),
    ]);

    expect(result.totalSkills).toBe(2);
    expect(result.skillIds).toEqual(['git-skill', 'fs-skill']);
    expect(result.totalTools).toBe(3);
    expect(result.categoryMap).toEqual({
      versioning: ['git_status', 'git_diff'],
      filesystem: ['read_file'],
    });
  });

  it('defaults to the full_toolset category and tolerates skills without manifests', () => {
    const noManifestDir = path.join(tempDir, 'bare-skill');
    fs.mkdirSync(noManifestDir, { recursive: true });

    const declaredDir = path.join(tempDir, 'declared-skill');
    writeManifest(declaredDir, { tools: [{ name: 'list_directory' }] });

    const result = projectCognitiveFirewallSkillMap([
      fixtureSkill('bare-skill', noManifestDir),
      fixtureSkill('declared-skill', declaredDir),
    ]);

    expect(result.totalSkills).toBe(2);
    expect(result.totalTools).toBe(1);
    expect(result.categoryMap.full_toolset).toEqual(['list_directory']);
  });

  it('isolates malformed manifests per skill without aborting the projection', () => {
    const goodDir = path.join(tempDir, 'good-skill');
    writeManifest(goodDir, { tools: [{ name: 'good_tool' }], metadata: { firewall_category: 'healthy' } });
    const badDir = path.join(tempDir, 'bad-skill');
    fs.mkdirSync(badDir, { recursive: true });
    fs.writeFileSync(path.join(badDir, 'manifest.json'), '{not-json', 'utf8');

    const result = projectCognitiveFirewallSkillMap([
      fixtureSkill('good-skill', goodDir),
      fixtureSkill('bad-skill', badDir),
    ]);

    expect(result.totalSkills).toBe(2);
    expect(result.totalTools).toBe(1);
    expect(result.categoryMap.healthy).toEqual(['good_tool']);
    // Legacy bridge parity: a skill with no valid tools still reserves its
    // (default) category bucket, kept empty.
    expect(result.categoryMap.full_toolset).toEqual([]);
  });

  it('dedupes tool names declared twice within the same skill', () => {
    const dir = path.join(tempDir, 'dupe-skill');
    writeManifest(dir, { tools: [{ name: 'read_file' }, { name: 'read_file' }] });

    const result = projectCognitiveFirewallSkillMap([fixtureSkill('dupe-skill', dir)]);

    expect(result.totalTools).toBe(1);
    expect(result.categoryMap.full_toolset).toEqual(['read_file']);
  });
});
