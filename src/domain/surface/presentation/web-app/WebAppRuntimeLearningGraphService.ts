import * as crypto from 'node:crypto';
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
  readonly kind?: 'explicit' | 'semantic';
  readonly weight?: number;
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
  readonly fingerprint?: string;
}

export interface LearningGraphPayload {
  readonly nodes: readonly LearningGraphNode[];
  readonly edges: readonly LearningGraphEdge[];
  readonly clusters: readonly LearningGraphCluster[];
  readonly memory: readonly LearningGraphMemoryCard[];
  readonly stats: Readonly<Record<string, unknown>>;
}

export interface SkillUsageRecord {
  readonly useCount: number;
  readonly lastUsedAt?: number;
  readonly createdBy?: string | null;
  readonly state?: string;
  readonly pinned?: boolean;
}

export interface SemanticDocument {
  readonly id: string;
  readonly text: string;
}

export interface SemanticNeighbor {
  readonly targetId: string;
  readonly score: number;
}

/**
 * Pluggable semantic similarity provider.
 * Defaults to a local, offline TF-IDF cosine engine; any vector/embedding adapter
 * (e.g. local ONNX or SQLite vector index) can be injected without changing graph logic.
 */
export interface SemanticSimilarityProvider {
  scorePairs(
    sources: readonly SemanticDocument[],
    targets: readonly SemanticDocument[],
  ): ReadonlyMap<string, readonly SemanticNeighbor[]>;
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

export interface CachedSkillFile {
  readonly mtimeMs: number;
  readonly entry: ParsedSkillEntry;
}

export interface LearningGraphServiceOptions {
  readonly skillRoots?: readonly string[];
  readonly usageFilePath?: string;
  readonly similarityProvider?: SemanticSimilarityProvider;
  readonly skillCache?: Map<string, CachedSkillFile>;
  readonly nowMs?: () => number;
}

const STALE_THRESHOLD_SECONDS = 90 * 86_400;
const MAX_SKILL_SEMANTIC_LINKS = 3;
const MAX_MEMORY_SEMANTIC_LINKS = 4;
const MIN_SKILL_SIMILARITY = 0.18;
const MIN_MEMORY_SIMILARITY = 0.15;

const sharedSkillFileCache = new Map<string, CachedSkillFile>();

function getDefaultSkillRoots(): readonly string[] {
  const roots = [
    path.join(process.cwd(), 'skills'),
    path.join(os.homedir(), '.zavorth', 'skills'),
  ];
  return Array.from(new Set(roots));
}

function getDefaultUsageFilePath(): string {
  return path.join(os.homedir(), '.zavorth', 'skills', '.usage.json');
}

/** Generates a stable 12-char SHA-256 content fingerprint for a memory chunk. */
export function computeMemoryFingerprint(content: string): string {
  return crypto.createHash('sha256').update(content.trim(), 'utf8').digest('hex').slice(0, 12);
}

/** Builds a position + content-identity node ID for a memory card. */
export function buildMemoryNodeId(source: 'memory' | 'profile', index: number, fingerprint: string): string {
  return `memory:${source}:${index}:${fingerprint}`;
}

function tokenizeUnicode(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu);
  return matches ? matches : [];
}

function extractWikiLinks(body: string): string[] {
  const links: string[] = [];
  const regex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
  let match: RegExpExecArray | null = regex.exec(body);
  while (match !== null) {
    const raw = match[1]?.trim();
    if (raw) {
      links.push(raw.toLowerCase());
    }
    match = regex.exec(body);
  }
  return links;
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

/**
 * Local, offline, language-agnostic TF-IDF cosine similarity provider.
 */
export class LocalTfIdfSimilarityProvider implements SemanticSimilarityProvider {
  public scorePairs(
    sources: readonly SemanticDocument[],
    targets: readonly SemanticDocument[],
  ): ReadonlyMap<string, readonly SemanticNeighbor[]> {
    const docFreq = new Map<string, number>();
    const allDocs = new Map<string, string[]>();

    for (const doc of [...sources, ...targets]) {
      if (allDocs.has(doc.id)) continue;
      const tokens = tokenizeUnicode(doc.text);
      allDocs.set(doc.id, tokens);
      const unique = new Set(tokens);
      for (const tok of unique) {
        docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
      }
    }

    const totalDocs = Math.max(1, allDocs.size);
    const vectors = new Map<string, { weights: Map<string, number>; norm: number }>();

    for (const [id, tokens] of allDocs.entries()) {
      const tf = new Map<string, number>();
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
      const weights = new Map<string, number>();
      let sumSq = 0;
      for (const [tok, count] of tf.entries()) {
        const df = docFreq.get(tok) ?? 1;
        const idf = Math.log((totalDocs + 1) / (df + 1)) + 1;
        const w = (1 + Math.log(count)) * idf;
        weights.set(tok, w);
        sumSq += w * w;
      }
      vectors.set(id, { weights, norm: Math.sqrt(sumSq) });
    }

    const result = new Map<string, readonly SemanticNeighbor[]>();

    for (const src of sources) {
      const srcVec = vectors.get(src.id);
      if (!srcVec || srcVec.norm === 0) {
        result.set(src.id, []);
        continue;
      }

      const scored: SemanticNeighbor[] = [];
      for (const tgt of targets) {
        if (tgt.id === src.id) continue;
        const tgtVec = vectors.get(tgt.id);
        if (!tgtVec || tgtVec.norm === 0) continue;

        let dot = 0;
        const [smaller, larger] =
          srcVec.weights.size <= tgtVec.weights.size
            ? [srcVec.weights, tgtVec.weights]
            : [tgtVec.weights, srcVec.weights];

        for (const [tok, w] of smaller.entries()) {
          const otherW = larger.get(tok);
          if (otherW !== undefined) {
            dot += w * otherW;
          }
        }

        if (dot > 0) {
          const cosine = dot / (srcVec.norm * tgtVec.norm);
          scored.push({ targetId: tgt.id, score: cosine });
        }
      }

      scored.sort((a, b) => b.score - a.score || a.targetId.localeCompare(b.targetId));
      result.set(src.id, scored);
    }

    return result;
  }
}

export class WebAppRuntimeLearningGraphService {
  private readonly skillRoots: readonly string[];
  private readonly usageFilePath: string;
  private readonly similarityProvider: SemanticSimilarityProvider;
  private readonly skillCache: Map<string, CachedSkillFile>;
  private readonly nowMs: () => number;

  public constructor(options: LearningGraphServiceOptions = {}) {
    this.skillRoots = options.skillRoots ?? getDefaultSkillRoots();
    this.usageFilePath = options.usageFilePath ?? getDefaultUsageFilePath();
    this.similarityProvider = options.similarityProvider ?? new LocalTfIdfSimilarityProvider();
    this.skillCache = options.skillCache ?? sharedSkillFileCache;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  public loadUsageStore(): Record<string, SkillUsageRecord> {
    if (!fs.existsSync(this.usageFilePath)) {
      return {};
    }
    try {
      const raw = fs.readFileSync(this.usageFilePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {};
      }
      const out: Record<string, SkillUsageRecord> = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
        const rec = value as Record<string, unknown>;
        const useCount = typeof rec.useCount === 'number' && Number.isFinite(rec.useCount)
          ? Math.max(0, Math.floor(rec.useCount))
          : 0;
        out[key] = {
          useCount,
          ...(typeof rec.lastUsedAt === 'number' && Number.isFinite(rec.lastUsedAt)
            ? { lastUsedAt: Math.floor(rec.lastUsedAt) }
            : {}),
          ...(typeof rec.createdBy === 'string' || rec.createdBy === null
            ? { createdBy: rec.createdBy }
            : {}),
          ...(typeof rec.state === 'string' ? { state: rec.state } : {}),
          ...(typeof rec.pinned === 'boolean' ? { pinned: rec.pinned } : {}),
        };
      }
      return out;
    } catch {
      return {};
    }
  }

  /** Records a real usage event for a skill and persists it atomically. */
  public recordSkillUsage(skillId: string): SkillUsageRecord {
    const normalized = skillId.replace(/^skill:/, '').trim();
    const store = this.loadUsageStore();
    const prev = store[normalized];
    const nowSec = Math.floor(this.nowMs() / 1000);
    const next: SkillUsageRecord = {
      ...prev,
      useCount: (prev?.useCount ?? 0) + 1,
      lastUsedAt: nowSec,
      state: 'active',
    };
    const updated: Record<string, SkillUsageRecord> = { ...store, [normalized]: next };

    fs.mkdirSync(path.dirname(this.usageFilePath), { recursive: true });
    const tmpPath = `${this.usageFilePath}.${process.pid}.${nowSec}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(updated, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.usageFilePath);
    return next;
  }

  private scanSkills(): {
    entries: ParsedSkillEntry[];
    cacheHits: number;
    cacheMisses: number;
  } {
    const seenIds = new Set<string>();
    const activeFiles = new Set<string>();
    const entries: ParsedSkillEntry[] = [];
    let cacheHits = 0;
    let cacheMisses = 0;

    for (const root of this.skillRoots) {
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
        activeFiles.add(skillFile);

        try {
          const stat = fs.statSync(skillFile);
          const cached = this.skillCache.get(skillFile);
          if (cached && cached.mtimeMs === stat.mtimeMs) {
            entries.push(cached.entry);
            cacheHits += 1;
            continue;
          }

          cacheMisses += 1;
          const raw = fs.readFileSync(skillFile, 'utf8');
          const { meta, body } = parseFrontmatter(raw);
          const label = typeof meta.name === 'string' && meta.name ? meta.name : id;
          const category =
            typeof meta.category === 'string' && meta.category ? meta.category.toLowerCase() : 'system';
          const state = typeof meta.state === 'string' && meta.state ? meta.state : 'active';
          const relatedRaw = meta.related_skills;
          const declaredRelated = Array.isArray(relatedRaw)
            ? relatedRaw
            : typeof relatedRaw === 'string'
              ? relatedRaw.split(',').map((s) => s.trim()).filter(Boolean)
              : [];
          const wikiLinks = extractWikiLinks(body);
          const related = Array.from(new Set([...declaredRelated, ...wikiLinks]));

          const entry: ParsedSkillEntry = {
            id,
            label,
            category,
            state,
            related,
            pinned: meta.pinned === 'true',
            createdBy: typeof meta.created_by === 'string' ? meta.created_by : null,
            timestamp: Math.floor(stat.mtimeMs / 1000),
            filePath: skillFile,
            bodyText: `${label} ${typeof meta.description === 'string' ? meta.description : ''} ${body.slice(0, 800)}`,
          };

          this.skillCache.set(skillFile, { mtimeMs: stat.mtimeMs, entry });
          entries.push(entry);
        } catch {
          continue;
        }
      }
    }

    // Prune deleted skill files from cache within our scanned roots
    for (const cachedPath of this.skillCache.keys()) {
      const belongsToRoots = this.skillRoots.some((r) => cachedPath.startsWith(r));
      if (belongsToRoots && !activeFiles.has(cachedPath)) {
        this.skillCache.delete(cachedPath);
      }
    }

    return { entries, cacheHits, cacheMisses };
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
    const { entries: skills, cacheHits, cacheMisses } = this.scanSkills();
    const usageStore = this.loadUsageStore();
    const nowSec = Math.floor(this.nowMs() / 1000);

    const nodes: LearningGraphNode[] = [];
    const edges: LearningGraphEdge[] = [];
    const memory: LearningGraphMemoryCard[] = [];
    const clusterCounts = new Map<string, number>();

    const skillLookup = new Map<string, ParsedSkillEntry>();
    for (const skill of skills) {
      skillLookup.set(skill.id.toLowerCase(), skill);
      skillLookup.set(skill.label.toLowerCase(), skill);

      const usage = usageStore[skill.id] ?? usageStore[skill.label];
      const useCount = usage ? usage.useCount : 0;
      const effectiveTimestamp = usage?.lastUsedAt ?? skill.timestamp;
      let state = usage?.state ?? skill.state;
      if (
        state === 'active' &&
        usage?.lastUsedAt !== undefined &&
        nowSec - usage.lastUsedAt > STALE_THRESHOLD_SECONDS
      ) {
        state = 'stale';
      }

      clusterCounts.set(skill.category, (clusterCounts.get(skill.category) ?? 0) + 1);
      nodes.push({
        id: skill.id,
        label: skill.label,
        kind: 'skill',
        category: skill.category,
        useCount,
        state,
        createdBy: usage?.createdBy ?? skill.createdBy,
        pinned: usage?.pinned ?? skill.pinned,
        timestamp: effectiveTimestamp,
      });
    }

    const edgeByKey = new Map<string, LearningGraphEdge>();
    const upsertEdge = (
      source: string,
      target: string,
      kind: 'explicit' | 'semantic',
      weight: number,
    ) => {
      if (source === target) return;
      const key = source < target ? `${source}\0${target}` : `${target}\0${source}`;
      const existing = edgeByKey.get(key);
      const clampedWeight = Math.round(Math.max(0.05, Math.min(1, weight)) * 100) / 100;
      if (!existing) {
        edgeByKey.set(key, { source, target, kind, weight: clampedWeight });
        return;
      }
      if (kind === 'explicit' || (existing.kind !== 'explicit' && clampedWeight > (existing.weight ?? 0))) {
        edgeByKey.set(key, { source, target, kind, weight: clampedWeight });
      }
    };

    // 1. Explicit edges from declared `related_skills` frontmatter and `[[wikilinks]]`
    for (const skill of skills) {
      for (const rel of skill.related) {
        const matched = skillLookup.get(rel.toLowerCase());
        if (matched) {
          upsertEdge(skill.id, matched.id, 'explicit', 1.0);
        }
      }
    }

    // 2. Semantic Skill <-> Skill edges (top-3 strongest neighbors, no artificial category stars)
    const skillDocs: SemanticDocument[] = skills.map((s) => ({
      id: s.id,
      text: s.bodyText,
    }));
    const skillPairs = this.similarityProvider.scorePairs(skillDocs, skillDocs);
    const skillCategoryById = new Map(skills.map((s) => [s.id, s.category]));

    for (const skill of skills) {
      const candidates = (skillPairs.get(skill.id) ?? [])
        .map((nbr) => {
          const sameCat = skillCategoryById.get(nbr.targetId) === skill.category;
          const boosted = Math.min(0.95, nbr.score + (sameCat ? 0.12 : 0));
          return { targetId: nbr.targetId, score: boosted };
        })
        .filter((nbr) => nbr.score >= MIN_SKILL_SIMILARITY)
        .sort((a, b) => b.score - a.score || a.targetId.localeCompare(b.targetId))
        .slice(0, MAX_SKILL_SEMANTIC_LINKS);

      for (const nbr of candidates) {
        upsertEdge(skill.id, nbr.targetId, 'semantic', nbr.score);
      }
    }

    // 3. Memory cards with stable SHA-256 fingerprints + top-4 weighted semantic edges to skills
    const memoryDocs: SemanticDocument[] = [];
    const memoryMetaById = new Map<string, { title: string; body: string }>();

    memorySources.forEach((src, index) => {
      const memSource: 'memory' | 'profile' = src.source === 'profile' ? 'profile' : 'memory';
      const title = src.title || src.label || `Memory ${index + 1}`;
      const body = src.content || src.snippet || '';
      const fingerprint = computeMemoryFingerprint(body || title);
      const memId = buildMemoryNodeId(memSource, index, fingerprint);

      memory.push({
        source: memSource,
        title,
        body,
        timestamp: src.timestamp ?? null,
        fingerprint,
      });

      nodes.push({
        id: memId,
        label: title,
        kind: 'memory',
        memorySource: memSource,
        category: 'memory',
        useCount: 0,
        state: 'active',
        createdBy: 'agent',
        pinned: false,
        timestamp: src.timestamp ?? null,
      });

      clusterCounts.set('memory', (clusterCounts.get('memory') ?? 0) + 1);
      memoryDocs.push({ id: memId, text: `${title}\n${body}` });
      memoryMetaById.set(memId, { title, body });
    });

    if (memoryDocs.length > 0 && skillDocs.length > 0) {
      const memSkillScores = this.similarityProvider.scorePairs(memoryDocs, skillDocs);
      for (const memDoc of memoryDocs) {
        const meta = memoryMetaById.get(memDoc.id);
        const lowered = `${meta?.title ?? ''}\n${meta?.body ?? ''}`.toLowerCase();
        const baseMap = new Map((memSkillScores.get(memDoc.id) ?? []).map((n) => [n.targetId, n.score]));

        const ranked: SemanticNeighbor[] = [];
        for (const skill of skills) {
          const baseScore = baseMap.get(skill.id) ?? 0;
          const nameMention =
            lowered.includes(skill.id.toLowerCase()) || lowered.includes(skill.label.toLowerCase());
          const combined = Math.min(0.98, baseScore + (nameMention ? 0.55 : 0));
          if (combined >= MIN_MEMORY_SIMILARITY) {
            ranked.push({ targetId: skill.id, score: combined });
          }
        }

        ranked
          .sort((a, b) => b.score - a.score || a.targetId.localeCompare(b.targetId))
          .slice(0, MAX_MEMORY_SEMANTIC_LINKS)
          .forEach((nbr) => {
            upsertEdge(memDoc.id, nbr.targetId, 'semantic', nbr.score);
          });
      }
    }

    for (const edge of edgeByKey.values()) {
      edges.push(edge);
    }

    const linkedIds = new Set<string>();
    let explicitEdges = 0;
    let semanticEdges = 0;
    for (const edge of edges) {
      linkedIds.add(edge.source);
      linkedIds.add(edge.target);
      if (edge.kind === 'explicit') explicitEdges += 1;
      else semanticEdges += 1;
    }

    const clusters: LearningGraphCluster[] = Array.from(clusterCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

    return {
      nodes,
      edges,
      clusters,
      memory,
      stats: {
        skillsCount: skills.length,
        memoryCount: memory.length,
        explicitEdges,
        semanticEdges,
        isolatedNodes: nodes.filter((n) => !linkedIds.has(n.id)).length,
        cacheHits,
        cacheMisses,
      },
    };
  }

  public getNodeDetail(
    id: string,
    memorySources: ReadonlyArray<{
      readonly title?: string;
      readonly label?: string;
      readonly content?: string;
      readonly snippet?: string;
    }> = [],
  ): { ok: boolean; kind: 'skill' | 'memory'; label: string; content: string } | null {
    if (id.startsWith('memory:')) {
      const parts = id.split(':');
      const fingerprint = parts[3];
      if (fingerprint) {
        const matched = memorySources.find((src, index) => {
          const title = src.title || src.label || `Memory ${index + 1}`;
          const body = src.content || src.snippet || '';
          return computeMemoryFingerprint(body || title) === fingerprint;
        });
        if (matched) {
          return {
            ok: true,
            kind: 'memory',
            label: matched.title || matched.label || id,
            content: matched.content || matched.snippet || '',
          };
        }
      }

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
    const skill = this.scanSkills().entries.find((s) => s.id === normalized || s.label === normalized);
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
    const skill = this.scanSkills().entries.find((s) => s.id === normalized || s.label === normalized);
    if (!skill) {
      return { ok: false, message: `Skill '${id}' not found.` };
    }
    fs.writeFileSync(skill.filePath, content, 'utf8');
    this.skillCache.delete(skill.filePath);
    return { ok: true };
  }

  public archiveSkillNode(id: string): { ok: boolean; message?: string } {
    if (id.startsWith('memory:')) {
      return { ok: false, message: 'Memory chunks cannot be archived here.' };
    }
    const normalized = id.replace(/^skill:/, '');
    const skill = this.scanSkills().entries.find((s) => s.id === normalized || s.label === normalized);
    if (!skill) {
      return { ok: false, message: `Skill '${id}' not found.` };
    }
    const skillDir = path.dirname(skill.filePath);
    const parentDir = path.dirname(skillDir);
    const archiveRoot = path.join(parentDir, '.archived');
    fs.mkdirSync(archiveRoot, { recursive: true });
    const dest = path.join(archiveRoot, `${path.basename(skillDir)}-${Date.now()}`);
    fs.renameSync(skillDir, dest);
    this.skillCache.delete(skill.filePath);
    return { ok: true, message: `Archived '${skill.label}'` };
  }
}
