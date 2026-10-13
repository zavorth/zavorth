import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SkillRegistryOpsService } from "../../../src/domain/ecosystem/infrastructure/skills/SkillRegistryOpsService.js";
import { SkillRegistryOpsHttpApiService } from "../../../src/domain/ecosystem/infrastructure/skills/SkillRegistryOpsHttpApiService.js";

describe('SkillRegistry Author Groups & Catalog Aggregation', () => {
  let tempSkillsDir: string;
  let tempWorkspaceRoot: string;

  beforeEach(() => {
    tempWorkspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-author-groups-test-'));
    tempSkillsDir = path.join(tempWorkspaceRoot, 'skills');
    fs.mkdirSync(tempSkillsDir, { recursive: true });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempWorkspaceRoot, { recursive: true, force: true });
    } catch {
      // safe cleanup
    }
  });

  function createMockSkill(options: {
    id: string;
    name: string;
    version: string;
    description: string;
    author?: string;
    authorGroup?: string;
  }) {
    const dir = path.join(tempSkillsDir, options.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `# ${options.name}\n${options.description}`, 'utf8');
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify(
        {
          name: options.name,
          version: options.version,
          description: options.description,
          author: options.author || 'Anonymous',
          authorGroup: options.authorGroup,
        },
        null,
        2
      ),
      'utf8'
    );
  }

  it('aggregates skills into distinct author groups in SkillRegistryOpsService', () => {
    createMockSkill({
      id: 'zavorth-core-shell',
      name: 'Core Shell',
      version: '1.0.0',
      description: 'Zavorth Core Shell Tooling',
      author: 'Zavorth Team',
      authorGroup: 'zavorth-official',
    });

    createMockSkill({
      id: 'zavorth-core-audit',
      name: 'Core Audit',
      version: '1.2.0',
      description: 'Zavorth Core Audit Tooling',
      author: 'Zavorth Team',
      authorGroup: 'zavorth-official',
    });

    createMockSkill({
      id: 'third-party-weather',
      name: 'Weather Tool',
      version: '0.9.0',
      description: 'Community weather report',
      author: 'AliceDev',
      authorGroup: 'weather-consortium',
    });

    createMockSkill({
      id: 'ungrouped-skill',
      name: 'Random Utility',
      version: '0.1.0',
      description: 'Simple uncategorized utility',
      author: 'BobCoder',
    });

    const ops = new SkillRegistryOpsService({ projectRoot: tempWorkspaceRoot, skillsDir: tempSkillsDir });
    const groups = ops.listAuthorGroupOverviews();

    expect(groups.length).toBe(3);

    const officialGroup = groups.find((g) => g.authorGroup === 'zavorth-official');
    expect(officialGroup).toBeDefined();
    expect(officialGroup?.skillCount).toBe(2);
    expect(officialGroup?.skills.map((s) => s.id).sort()).toEqual(['zavorth-core-audit', 'zavorth-core-shell']);

    const weatherGroup = groups.find((g) => g.authorGroup === 'weather-consortium');
    expect(weatherGroup).toBeDefined();
    expect(weatherGroup?.skillCount).toBe(1);
    expect(weatherGroup?.author).toBe('AliceDev');

    // Falls back to author if authorGroup is omitted
    const bobGroup = groups.find((g) => g.authorGroup === 'BobCoder');
    expect(bobGroup).toBeDefined();
    expect(bobGroup?.skillCount).toBe(1);
  });

  it('exposes authorGroups in HTTP API snapshot and handles author_groups action', async () => {
    createMockSkill({
      id: 'skill-alpha',
      name: 'Alpha Skill',
      version: '1.0.0',
      description: 'Alpha Tooling',
      author: 'Core Org',
      authorGroup: 'core-tier',
    });

    const apiService = new SkillRegistryOpsHttpApiService();
    const snapshot = apiService.buildSnapshot(tempWorkspaceRoot);

    expect(snapshot.authorGroups).toBeDefined();
    expect(snapshot.authorGroups.length).toBe(1);
    expect(snapshot.authorGroups[0].authorGroup).toBe('core-tier');
    expect(snapshot.skills[0].author).toBe('Core Org');
    expect(snapshot.skills[0].authorGroup).toBe('core-tier');

    // Test direct action dispatch
    const actionResult = apiService.runAction(
      { action: 'author_groups' },
      tempWorkspaceRoot
    );

    expect(actionResult.ok).toBe(true);
    expect(actionResult.result?.action).toBe('author_groups');
    expect(actionResult.result?.authorGroups?.length).toBe(1);
    expect(actionResult.result?.count).toBe(1);
  });
});
