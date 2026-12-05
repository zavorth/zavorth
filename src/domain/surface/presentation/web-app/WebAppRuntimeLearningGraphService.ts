import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface LearningGraphNode {
  readonly id: string;
  readonly label: string;
  readonly kind: 'memory' | 'skill';
  readonly memorySource?: 'memory' | 'profile';
  readonly timestamp?: number | null;
  readonly category: string;
  readonly useCount: number;
  readonly state: string;
  readonly createdBy: string | null;
  readonly pinned: boolean;
}

export interface LearningGraphEdge {
  readonly source: string;
  readonly target: string;
}

export interface LearningGraphCluster {
  readonly category: string;
  readonly count: number;
}

export interface LearningGraphMemoryCard {
  readonly source: 'memory' | 'profile';
  readonly timestamp?: number | null;
  readonly title: string;
  readonly body: string;
}

export interface LearningGraphPayload {
  readonly nodes: readonly LearningGraphNode[];
  readonly edges: readonly LearningGraphEdge[];
  readonly clusters: readonly LearningGraphCluster[];
  readonly memory: readonly LearningGraphMemoryCard[];
  readonly stats: Readonly<Record<string, unknown>>;
}

interface ParsedSkillEntry {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly state: string;
  readonly related: readonly string[];
  readonly pinned: boolean;
  readonly createdBy: string | null;
  readonly timestamp: number | null;
  readonly filePath: string;
  readonly bodyText: string;
}

function getCandidateSkillRoots(): readonly string[] {
  const roots = [
    path.join(process.cwd(), 'skills'),
    path.join(os.homedir(), '.zavorth', 'skills'),
  ];
  return Array.from(new Set(roots));
}

function parseFrontmatter(raw: string): { meta: Record<string, string | string[]>; body: string } {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { meta: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized };
  }
  const block = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5);
  const meta: Record<string, string | string[]> = {};

  for (const line of block.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (!key) continue;
    if (val.startsWith('[') && val.endsWith(']')) {
      meta[key] = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else {
      meta[key] = val.replace(/^['"]|['"]$/g, '');
    }
  }
  return { meta, body };
}

function tokenize(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9\u00c0-\u024f]{4,}/g) ?? [];
  return new Set(words);
}

export class WebAppRuntimeLearningGraphService {
  private scanSkills(): ParsedSkillEntry[] {
    const seenIds = new Set<string>();
    const entries: ParsedSkillEntry[] = [];

    for (const root of getCandidateSkillRoots()) {
      if (!fs.existsSync(root)) continue;
      let dirents: fs.Dirent[] = [];
      try {
        dirents = fs.readdirSync(root, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const dir of dirents) {
        if (!dir.isDirectory() || dir.name.startsWith('.')) continue;
        const skillFile = path.join(root, dir.name, 'SKILL.md');
        if (!fs.existsSync(skillFile)) continue;

        const id = dir.name;
        if (seenIds.has(id)) continue;
        seenIds.add(id);

        try {
          const raw = fs.readFileSync(skillFile, 'utf8');
          const stat = fs.statSync(skillFile);
          const { meta, body } = parseFrontmatter(raw);
          const label = typeof meta.name === 'string' && meta.name ? meta.name : id;
          const category =
            typeof meta.category === 'string' && meta.category ? meta.category.toLowerCase() : 'system';
          const state = typeof meta.state === 'string' && meta.state ? meta.state : 'active';
          const relatedRaw = meta.related_skills;
          const related = Array.isArray(relatedRaw)
            ? relatedRaw
            : typeof relatedRaw === 'string'
              ? relatedRaw.split(',').map((s) => s.trim()).filter(Boolean)
              : [];

          entries.push({
            id,
            label,
            category,
            state,
            related,
            pinned: meta.pinned === 'true',
            createdBy: typeof meta.created_by === 'string' ? meta.created_by : null,
            timestamp: Math.floor(stat.mtimeMs / 1000),
            filePath: skillFile,
            bodyText: `${label} ${typeof meta.description === 'string' ? meta.description : ''} ${body.slice(0, 600)}`,
          });
        } catch {
          continue;
        }
      }
    }

    return entries;
  }

  public buildGraph(
    memorySources: ReadonlyArray<{
      readonly title?: string;
      readonly label?: string;
      readonly source?: string;
      readonly content?: string;
      readonly snippet?: string;
      readonly timestamp?: number | null;
    }> = [],
  ): LearningGraphPayload {
    const skills = this.scanSkills();
    const nodes: LearningGraphNode[] = [];
    const edges: LearningGraphEdge[] = [];
    const memory: LearningGraphMemoryCard[] = [];
    const clusterCounts = new Map<string, number>();

    const skillTokens = new Map<string, Set<string>>();
    for (const skill of skills) {
      clusterCounts.set(skill.category, (clusterCounts.get(skill.category) ?? 0) + 1);
      skillTokens.set(skill.id, tokenize(skill.bodyText));
      nodes.push({
        id: skill.id,
        label: skill.label,
        kind: 'skill',
        category: skill.category,
        useCount: Math.max(1, skill.related.length + 1),
        state: skill.state,
        createdBy: skill.createdBy,
        pinned: skill.pinned,
        timestamp: skill.timestamp,
      });
    }

    const skillIdSet = new Set(skills.map((s) => s.id));
    const edgeSeen = new Set<string>();
    const pushEdge = (source: string, target: string) => {
      if (source === target) return;
      const key = source < target ? `${source}\0${target}` : `${target}\0${source}`;
      if (edgeSeen.has(key)) return;
      edgeSeen.add(key);
      edges.push({ source, target });
    };

    // 1. Declared related_skills links (Hermes learning_graph pattern)
    let hasDeclaredLinks = false;
    for (const skill of skills) {
      for (const rel of skill.related) {
        if (skillIdSet.has(rel)) {
          pushEdge(skill.id, rel);
          hasDeclaredLinks = true;
        }
      }
    }

    // 2. Category constellation links when skills don't declare explicit related_skills
    if (!hasDeclaredLinks) {
      const byCategory = new Map<string, ParsedSkillEntry[]>();
      for (const skill of skills) {
        const list = byCategory.get(skill.category) ?? [];
        list.push(skill);
        byCategory.set(skill.category, list);
      }
      for (const group of byCategory.values()) {
        for (let i = 1; i < group.length; i += 1) {
          pushEdge(group[0].id, group[i].id);
        }
      }
    }

    // 3. Memory cards + lexical overlap edges to skills
    memorySources.forEach((src, index) => {
      const memSource: 'memory' | 'profile' = src.source === 'profile' ? 'profile' : 'memory';
      const title = src.title || src.label || `Memory ${index + 1}`;
      const body = src.content || src.snippet || '';
      const memId = `memory:${memSource}:${index}`;
      memory.push({ source: memSource, title, body, timestamp: src.timestamp ?? null });
      nodes.push({
        id: memId,
        label: title,
        kind: 'memory',
        memorySource: memSource,
        category: 'memory',
        useCount: 1,
        state: 'active',
        createdBy: 'agent',
        pinned: false,
        timestamp: src.timestamp ?? null,
      });
      clusterCounts.set('memory', (clusterCounts.get('memory') ?? 0) + 1);

      const mTokens = tokenize(`${title} ${body}`);
      for (const [skillId, sTokens] of skillTokens.entries()) {
        let overlap = 0;
        for (const tok of mTokens) {
          if (sTokens.has(tok)) overlap += 1;
        }
        if (overlap >= 2) {
          pushEdge(memId, skillId);
        }
      }
    });

    const clusters: LearningGraphCluster[] = Array.from(clusterCounts.entries()).map(
      ([category, count]) => ({ category, count }),
    );

    return {
      nodes,
      edges,
      clusters,
      memory,
      stats: { skillsCount: skills.length, memoryCount: memory.length },
    };
  }

  public getNodeDetail(
    id: string,
    memorySources: ReadonlyArray<{ readonly title?: string; readonly label?: string; readonly content?: string; readonly snippet?: string }> = [],
  ): { ok: boolean; kind: 'skill' | 'memory'; label: string; content: string } | null {
    if (id.startsWith('memory:')) {
      const parts = id.split(':');
      const idx = Number(parts[2]);
      const item = Number.isFinite(idx) ? memorySources[idx] : undefined;
      if (!item) return null;
      return {
        ok: true,
        kind: 'memory',
        label: item.title || item.label || id,
        content: item.content || item.snippet || '',
      };
    }

    const normalized = id.replace(/^skill:/, '');
    const skill = this.scanSkills().find((s) => s.id === normalized || s.label === normalized);
    if (!skill) return null;
    try {
      const content = fs.readFileSync(skill.filePath, 'utf8');
      return { ok: true, kind: 'skill', label: skill.label, content };
    } catch {
      return null;
    }
  }

  public editNode(id: string, content: string): { ok: boolean; message?: string } {
    if (id.startsWith('memory:')) {
      return { ok: false, message: 'Memory chunks are managed via memory tools.' };
    }
    const normalized = id.replace(/^skill:/, '');
    const skill = this.scanSkills().find((s) => s.id === normalized || s.label === normalized);
    if (!skill) {
      return { ok: false, message: `Skill '${id}' not found.` };
    }
    fs.writeFileSync(skill.filePath, content, 'utf8');
    return { ok: true };
  }

  public archiveSkillNode(id: string): { ok: boolean; message?: string } {
    if (id.startsWith('memory:')) {
      return { ok: false, message: 'Memory chunks cannot be archived here.' };
    }
    const normalized = id.replace(/^skill:/, '');
    const skill = this.scanSkills().find((s) => s.id === normalized || s.label === normalized);
    if (!skill) {
      return { ok: false, message: `Skill '${id}' not found.` };
    }
    const skillDir = path.dirname(skill.filePath);
    const parentDir = path.dirname(skillDir);
    const archiveRoot = path.join(parentDir, '.archived');
    fs.mkdirSync(archiveRoot, { recursive: true });
    const dest = path.join(archiveRoot, `${path.basename(skillDir)}-${Date.now()}`);
    fs.renameSync(skillDir, dest);
    return { ok: true, message: `Archived '${skill.label}'` };
  }
}
