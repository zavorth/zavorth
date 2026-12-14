import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { resolveZavorthDataDir } from '../../../../shared/config/index.js';
import type { ZavorthPackageManifest } from '../../../../contracts/package/ZavorthPackageManifest.js';

export const SKILL_PACKAGE_MUTATION_ACTIONS = [
  'edit',
  'enable',
  'disable',
  'promote',
  'rollback',
] as const;

export type SkillPackageMutationAction = (typeof SKILL_PACKAGE_MUTATION_ACTIONS)[number];

export type SkillMetadata = {
  name: string;
  description: string;
  version: string;
};

export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  version: string;
  root: 'skills' | 'skill-library';
  directory: string;
  enabled: boolean;
  duplicated: boolean;
};

export type SkillRevision = {
  revisionId: string;
  skillId: string;
  action: SkillPackageMutationAction;
  author: string;
  reviewNote: string;
  previousHash: string;
  currentHash: string;
  diffSummary: string;
  timestamp: string;
  snapshot: string | null;
};

export type SkillMutationReview = {
  author: string;
  reviewNote: string;
};

export interface SkillPackageServiceOptions {
  readonly skillsRoot?: string;
  readonly libraryRoot?: string;
  readonly stateDir?: string;
  readonly now?: () => Date;
}

/**
 * Skill package service.
 *
 * One namespace over every skill root: the curated directory and the library
 * enumerate as a single set, duplicates surface by name, and every mutation
 * — edit, enable, disable, promote, rollback — requires an explicit review
 * and records a revision with hashes, author, diff summary, and the exact
 * previous content for restoration. A mutation without review is refused.
 */
export class SkillPackageService {
  private static defaultService: SkillPackageService | null = null;

  private readonly skillsRoot: string;
  private readonly libraryRoot: string;
  private readonly stateDir: string;
  private readonly now: () => Date;

  constructor(options: SkillPackageServiceOptions = {}) {
    this.skillsRoot = options.skillsRoot ?? path.join(process.cwd(), 'skills');
    this.libraryRoot = options.libraryRoot ?? path.join(process.cwd(), 'skill-library');
    this.stateDir = options.stateDir ?? resolveZavorthDataDir(process.cwd(), 'runtime', 'skill-packages');
    this.now = options.now ?? (() => new Date());
  }

  public static getDefault(): SkillPackageService {
    if (!this.defaultService) {
      this.defaultService = new SkillPackageService();
    }
    return this.defaultService;
  }

  public listSkills(query?: string): SkillSummary[] {
    const all = [...this.scanRoot(this.libraryRoot, 'skill-library'), ...this.scanRoot(this.skillsRoot, 'skills')];
    const byName = new Map<string, number>();
    for (const skill of all) {
      byName.set(skill.name, (byName.get(skill.name) ?? 0) + 1);
    }
    const normalized = query ? query.trim().toLowerCase() : '';
    return all
      .filter((skill) =>
        !normalized ||
        skill.id.toLowerCase().includes(normalized) ||
        skill.name.toLowerCase().includes(normalized) ||
        skill.description.toLowerCase().includes(normalized))
      .map((skill) => ({ ...skill, duplicated: (byName.get(skill.name) ?? 0) > 1 }));
  }

  public readSkill(id: string): { id: string; metadata: SkillMetadata; content: string; directory: string } | null {
    const entry = this.resolveSkill(id);
    if (!entry) {
      return null;
    }
    const skillMd = path.join(entry.directory, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      return null;
    }
    const content = fs.readFileSync(skillMd, 'utf-8');
    return {
      id: entry.id,
      metadata: this.parseMetadata(content, entry.id),
      content,
      directory: entry.directory,
    };
  }

  public buildUpcSkillPackage(id: string): ZavorthPackageManifest | null {
    const skill = this.readSkill(id);
    if (!skill) {
      return null;
    }
    return this.composeUpcSkillPackage(skill);
  }

  public async editSkill(
    id: string,
    content: string,
    review: SkillMutationReview,
  ): Promise<SkillRevision> {
    this.requireReview(review);
    const entry = this.requireSkill(id);
    const skillMd = path.join(entry.directory, 'SKILL.md');
    const previousContent = fs.existsSync(skillMd) ? fs.readFileSync(skillMd, 'utf-8') : '';
    const previousHash = hashContent(previousContent);
    const currentHash = hashContent(content);

    fs.mkdirSync(entry.directory, { recursive: true });
    fs.writeFileSync(skillMd, content, 'utf-8');
    if (previousHash === currentHash) {
      fs.writeFileSync(skillMd, previousContent || content, 'utf-8');
      throw new Error(`Skill "${id}" edit produced no content change; nothing to review.`);
    }

    return this.recordRevision({
      skillId: id,
      action: 'edit',
      review,
      previousHash,
      currentHash,
      diffSummary: diffSummary(previousContent, content),
      snapshot: previousContent,
    });
  }

  public async enableSkill(id: string, review: SkillMutationReview): Promise<SkillRevision> {
    return this.setSkillEnabled(id, true, review);
  }

  public async disableSkill(id: string, review: SkillMutationReview): Promise<SkillRevision> {
    return this.setSkillEnabled(id, false, review);
  }

  public async promoteSkill(id: string, review: SkillMutationReview): Promise<SkillRevision> {
    this.requireReview(review);
    const entry = this.requireSkill(id);
    if (entry.root !== 'skill-library') {
      throw new Error(`Skill "${id}" already lives in the curated root; nothing to promote.`);
    }
    const sourceMd = path.join(entry.directory, 'SKILL.md');
    if (!fs.existsSync(sourceMd)) {
      throw new Error(`Skill "${id}" has no SKILL.md to promote.`);
    }
    const previousContent = fs.readFileSync(sourceMd, 'utf-8');
    const targetDir = path.join(this.skillsRoot, entry.id);
    if (fs.existsSync(targetDir)) {
      throw new Error(`Skill "${entry.id}" already exists in the curated root.`);
    }
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, 'SKILL.md'), previousContent, 'utf-8');

    return this.recordRevision({
      skillId: id,
      action: 'promote',
      review,
      previousHash: hashContent(previousContent),
      currentHash: hashContent(previousContent),
      diffSummary: 'promoted from the library to the curated root',
      snapshot: null,
    });
  }

  public async rollbackSkill(id: string, review: SkillMutationReview): Promise<SkillRevision> {
    this.requireReview(review);
    const entry = this.requireSkill(id);
    const revisions = this.listRevisions(id);
    const lastRevision = revisions[revisions.length - 1];
    if (!lastRevision) {
      throw new Error(`Skill "${id}" has no recorded revision to roll back to.`);
    }
    if (lastRevision.snapshot === null) {
      throw new Error(`Revision ${lastRevision.revisionId} of "${id}" holds no content snapshot to restore.`);
    }
    const skillMd = path.join(entry.directory, 'SKILL.md');
    const currentContent = fs.existsSync(skillMd) ? fs.readFileSync(skillMd, 'utf-8') : '';
    fs.writeFileSync(skillMd, lastRevision.snapshot, 'utf-8');

    return this.recordRevision({
      skillId: id,
      action: 'rollback',
      review,
      previousHash: hashContent(currentContent),
      currentHash: hashContent(lastRevision.snapshot),
      diffSummary: `restored revision ${lastRevision.revisionId}`,
      snapshot: currentContent,
    });
  }

  public listRevisions(id: string): SkillRevision[] {
    const file = this.revisionsPath(id);
    if (!fs.existsSync(file)) {
      return [];
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as unknown;
      return Array.isArray(parsed) ? (parsed as SkillRevision[]) : [];
    } catch {
      return [];
    }
  }

  private async setSkillEnabled(
    id: string,
    enabled: boolean,
    review: SkillMutationReview,
  ): Promise<SkillRevision> {
    this.requireReview(review);
    this.requireSkill(id);
    const state = this.loadState();
    const previous = state[id]?.enabled ?? true;
    if (previous === enabled) {
      throw new Error(`Skill "${id}" is already ${enabled ? 'enabled' : 'disabled'}.`);
    }
    state[id] = { ...(state[id] ?? {}), enabled };
    this.saveState(state);

    const skill = this.readSkill(id);
    const contentHash = hashContent(skill?.content ?? '');
    return this.recordRevision({
      skillId: id,
      action: enabled ? 'enable' : 'disable',
      review,
      previousHash: contentHash,
      currentHash: contentHash,
      diffSummary: `set enabled=${enabled}`,
      snapshot: null,
    });
  }

  private composeUpcSkillPackage(skill: NonNullable<ReturnType<SkillPackageService['readSkill']>>): ZavorthPackageManifest {
    return {
      schemaVersion: 'zavorth.package/v1',
      id: skill.metadata.name,
      version: skill.metadata.version,
      label: skill.metadata.name,
      summary: skill.metadata.description,
      description: skill.metadata.description,
      kind: 'skill',
      kinds: ['skill'],
      tags: [],
      author: null,
      license: null,
      homepage: null,
      source: {
        kind: 'local',
        locator: path.relative(process.cwd(), path.join(skill.directory, 'SKILL.md')),
        digest: hashContent(skill.content),
        trusted: true,
      },
      compatibility: null,
      capabilities: [],
      permissions: [],
      entrypoint: null,
      lifecycle: null,
      policy: null,
      settingsSchema: null,
      governance: null,
      activation: null,
      requirements: null,
      provider: null,
      channel: null,
      skill: { document: 'SKILL.md' },
      capability: null,
      extensions: {},
    };
  }

  private requireSkill(id: string): { id: string; directory: string; root: 'skills' | 'skill-library' } {
    const entry = this.resolveSkill(id);
    if (!entry) {
      throw new Error(`Skill "${id}" was not found in any root.`);
    }
    return entry;
  }

  private resolveSkill(id: string): { id: string; directory: string; root: 'skills' | 'skill-library' } | null {
    const candidates = [
      { root: 'skills' as const, dir: path.join(this.skillsRoot, id) },
      { root: 'skill-library' as const, dir: path.join(this.libraryRoot, id) },
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(candidate.dir, 'SKILL.md'))) {
        return { id, directory: candidate.dir, root: candidate.root };
      }
    }
    for (const candidate of candidates) {
      if (fs.existsSync(candidate.dir)) {
        return { id, directory: candidate.dir, root: candidate.root };
      }
    }
    return null;
  }

  private scanRoot(root: string, rootName: 'skills' | 'skill-library'): SkillSummary[] {
    if (!fs.existsSync(root)) {
      return [];
    }
    const state = this.loadState();
    const skills: SkillSummary[] = [];

    const walk = (dir: string, depth: number): void => {
      if (depth > 3) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') {
          continue;
        }
        const directory = path.join(dir, entry.name);
        const skillMd = path.join(directory, 'SKILL.md');
        if (fs.existsSync(skillMd)) {
          const content = fs.readFileSync(skillMd, 'utf-8');
          const metadata = this.parseMetadata(content, entry.name);
          skills.push({
            id: entry.name,
            name: metadata.name,
            description: metadata.description,
            version: metadata.version,
            root: rootName,
            directory,
            enabled: state[entry.name]?.enabled ?? true,
            duplicated: false,
          });
        } else {
          walk(directory, depth + 1);
        }
      }
    };

    walk(root, 0);
    return skills.sort((a, b) => a.name.localeCompare(b.name));
  }

  private parseMetadata(content: string, fallbackName: string): SkillMetadata {
    const metadata: SkillMetadata = {
      name: fallbackName,
      description: '',
      version: '0.0.0',
    };
    const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (frontmatterMatch) {
      const lines = frontmatterMatch[1].split(/\r?\n/);
      let activeMultilineKey: 'description' | null = null;
      const multilineBuffer: string[] = [];

      const flushMultiline = (): void => {
        if (activeMultilineKey === 'description' && multilineBuffer.length > 0) {
          metadata.description = multilineBuffer.join(' ').trim();
        }
        activeMultilineKey = null;
        multilineBuffer.length = 0;
      };

      for (const line of lines) {
        if (activeMultilineKey && (/^\s+/.test(line) || line.trim() === '')) {
          if (line.trim()) {
            multilineBuffer.push(line.trim());
          }
          continue;
        }
        flushMultiline();
        const separator = line.indexOf(':');
        if (separator <= 0) continue;
        const key = line.slice(0, separator).trim().toLowerCase();
        const rawValue = line.slice(separator + 1).trim();
        const unquoted = rawValue.replace(/^['"]|['"]$/g, '').trim();
        if (key === 'name' && unquoted) metadata.name = unquoted;
        if (key === 'version' && unquoted) metadata.version = unquoted;
        if (key === 'description') {
          if (rawValue === '|' || rawValue === '>' || rawValue === '|-' || rawValue === '>-') {
            activeMultilineKey = 'description';
          } else {
            metadata.description = unquoted;
          }
        }
      }
      flushMultiline();
    }

    if (!metadata.description) {
      const body = frontmatterMatch ? content.slice(frontmatterMatch[0].length) : content;
      const fallbackLine = body
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('```') && !line.startsWith('---'));
      if (fallbackLine) {
        metadata.description = fallbackLine.slice(0, 240);
      }
    }

    return metadata;
  }

  private requireReview(review: SkillMutationReview): void {
    if (!review.author.trim() || !review.reviewNote.trim()) {
      throw new Error('Skill mutations require a review: author and reviewNote must be non-empty.');
    }
  }

  private recordRevision(input: {
    skillId: string;
    action: SkillPackageMutationAction;
    review: SkillMutationReview;
    previousHash: string;
    currentHash: string;
    diffSummary: string;
    snapshot: string | null;
  }): SkillRevision {
    const revision: SkillRevision = {
      revisionId: `rev-${randomUUID()}`,
      skillId: input.skillId,
      action: input.action,
      author: input.review.author,
      reviewNote: input.review.reviewNote,
      previousHash: input.previousHash,
      currentHash: input.currentHash,
      diffSummary: input.diffSummary,
      timestamp: this.now().toISOString(),
      snapshot: input.snapshot,
    };
    const file = this.revisionsPath(input.skillId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const revisions = this.listRevisions(input.skillId);
    revisions.push(revision);
    fs.writeFileSync(file, JSON.stringify(revisions, null, 2), 'utf-8');
    return revision;
  }

  private revisionsPath(id: string): string {
    const safeId = id.replace(/[^a-z0-9._-]/gi, '_');
    return path.join(this.stateDir, 'revisions', `${safeId}.json`);
  }

  private loadState(): Record<string, { enabled?: boolean }> {
    const file = path.join(this.stateDir, 'state.json');
    if (!fs.existsSync(file)) {
      return {};
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, unknown>;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, { enabled?: boolean }>) : {};
    } catch {
      return {};
    }
  }

  private saveState(state: Record<string, { enabled?: boolean }>): void {
    fs.mkdirSync(this.stateDir, { recursive: true });
    fs.writeFileSync(path.join(this.stateDir, 'state.json'), JSON.stringify(state, null, 2), 'utf-8');
  }
}

function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

function diffSummary(previous: string, current: string): string {
  const previousLines = previous ? previous.split(/\r?\n/) : [];
  const currentLines = current ? current.split(/\r?\n/) : [];
  const previousSet = new Map<string, number>();
  for (const line of previousLines) {
    previousSet.set(line, (previousSet.get(line) ?? 0) + 1);
  }
  let removed = 0;
  for (const line of currentLines) {
    const count = previousSet.get(line) ?? 0;
    if (count > 0) {
      previousSet.set(line, count - 1);
    }
  }
  for (const count of previousSet.values()) {
    removed += count;
  }
  const added = Math.max(0, currentLines.length - (previousLines.length - removed));
  return `+${added} -${removed} lines`;
}
