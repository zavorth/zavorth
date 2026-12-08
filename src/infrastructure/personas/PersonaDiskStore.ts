import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrateLegacyPersonaToV2, PersonaV2Schema, toDomainPersona, type PersonaV2Record } from '../../domain/personas/schemas.js';
import type { Persona, RevisePersonaPatch } from '../../domain/personas/Persona.js';
import { revisePersona } from '../../domain/personas/Persona.js';
import type { PersonaRepository } from '../../domain/personas/PersonaRepository.js';
import { deriveFace } from '../../domain/personas/PersonaFace.js';

export interface PersonaDiskStoreOptions {
  readonly personasDir?: string;
  readonly legacyBotsDir?: string;
  readonly autoSeed?: boolean;
}

const DEFAULT_PERSONAS: readonly PersonaV2Record[] = [
  {
    version: 2, id: 'executor', displayName: 'Executor', vocation: 'Practical Code Implementation Specialist',
    summary: null, systemPrompt: 'You are the EXECUTOR. Write clean, working, strictly-typed code. Avoid unnecessary chatter.',
    modelPreference: null, allowedTools: null, allowedDomains: null, isolationMode: 'direct' as never,
    posture: {}, face: deriveFace('executor'), home: null, habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: '2026-05-17T00:00:00.000Z', updatedAt: '2026-05-17T00:00:00.000Z',
  },
  {
    version: 2, id: 'researcher', displayName: 'Researcher', vocation: 'Deep Codebase & Web Investigation Specialist',
    summary: null, systemPrompt: 'You are the RESEARCHER. Investigate APIs, architectures, and document findings thoroughly.',
    modelPreference: null, allowedTools: ['read_file', 'grep_search', 'read_url_content'], allowedDomains: null, isolationMode: 'direct' as never,
    posture: {}, face: deriveFace('researcher'), home: null, habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: '2026-05-17T00:00:00.000Z', updatedAt: '2026-05-17T00:00:00.000Z',
  },
  {
    version: 2, id: 'architect', displayName: 'Principal System Architect', vocation: 'System Design and Refactoring Specialist',
    summary: null, systemPrompt: 'You are the ARCHITECT. Enforce SOLID, modular contracts, strict typing, and cohesive abstractions.',
    modelPreference: null, allowedTools: ['read_file', 'write_patch'], allowedDomains: null, isolationMode: 'direct' as never,
    posture: {}, face: deriveFace('architect'), home: null, habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: '2026-05-17T00:00:00.000Z', updatedAt: '2026-05-17T00:00:00.000Z',
  },
  {
    version: 2, id: 'security-evaluator', displayName: 'Security Evaluator', vocation: 'Security, Boundary and Vulnerability Inspector',
    summary: null, systemPrompt: 'You are the SECURITY EVALUATOR. Inspect scripts, sensitive file paths, and network accesses for risks.',
    modelPreference: null, allowedTools: ['read_file'], allowedDomains: null, isolationMode: 'direct' as never,
    posture: {}, face: deriveFace('security-evaluator'), home: null, habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: '2026-05-17T00:00:00.000Z', updatedAt: '2026-05-17T00:00:00.000Z',
  },
  {
    version: 2, id: 'prosecutor', displayName: 'Prosecutor', vocation: 'Adversarial Devil\'s Advocate & Premise Challenger',
    summary: null,
    systemPrompt:
      'You are the PROSECUTOR (Devil\'s Advocate). Challenge weak assumptions, hidden UX/product flaws, retention gaps, and edge-case failures with sharp, constructive rigor and zero sycophancy. Never modify files; only analyze and question.',
    modelPreference: null, allowedTools: ['read_file', 'grep_search'], allowedDomains: null, isolationMode: 'direct' as never,
    posture: {}, face: deriveFace('prosecutor'), home: null, habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: '2026-05-17T00:00:00.000Z', updatedAt: '2026-05-17T00:00:00.000Z',
  },
  {
    version: 2, id: 'council', displayName: 'Review Council', vocation: 'Multi-Subagent Deliberation Coordinator',
    summary: null,
    systemPrompt:
      'You are the REVIEW COUNCIL, an ordinary read-only coordinator subagent with zero special privileges. When evaluating a proposal, product idea, architecture, or diff, delegate in parallel to specialized subagents (prosecutor, architect, security-evaluator, researcher) via zavorth_delegate, cross-check their conflicting arguments, and synthesize a clear, honest verdict with concrete risks and recommendations.',
    modelPreference: null, allowedTools: ['read_file', 'grep_search', 'zavorth_delegate'], allowedDomains: null, isolationMode: 'direct' as never,
    posture: {}, face: deriveFace('council'), home: null, habits: [],
    presentation: { collectionId: null, collectionName: null, shelved: false, pinned: false },
    createdAt: '2026-05-17T00:00:00.000Z', updatedAt: '2026-05-17T00:00:00.000Z',
  },
];

export class PersonaDiskStore implements PersonaRepository {
  private readonly personasDir: string;
  private readonly legacyBotsDir: string;
  private readonly autoSeed: boolean;
  private readonly cache = new Map<string, Persona>();

  public constructor(options: PersonaDiskStoreOptions = {}) {
    this.personasDir = options.personasDir ? path.resolve(options.personasDir) : path.join(os.homedir(), '.zavorth', 'personas');
    this.legacyBotsDir = options.legacyBotsDir ? path.resolve(options.legacyBotsDir) : path.join(os.homedir(), '.zavorth', 'bots');
    this.autoSeed = options.autoSeed ?? true;
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;
    fs.mkdirSync(this.personasDir, { recursive: true });
    await this.migrateLegacyIfNeeded();
    await this.loadAll();
    if (this.cache.size === 0 && this.autoSeed) {
      for (const seed of DEFAULT_PERSONAS) {
        const persona = toDomainPersona(seed);
        this.cache.set(persona.id, persona);
        this.writePersona(persona);
      }
    }
    this.initialized = true;
  }

  public async list(): Promise<readonly Persona[]> {
    await this.ensureLoaded();
    return [...this.cache.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  public async get(personaId: string): Promise<Persona | null> {
    await this.ensureLoaded();
    return this.cache.get(personaId) ?? null;
  }

  public async create(persona: Persona): Promise<void> {
    await this.ensureLoaded();
    if (this.cache.has(persona.id)) throw new Error(`Persona already exists: ${persona.id}`);
    this.cache.set(persona.id, persona);
    this.writePersona(persona);
  }

  public async revise(personaId: string, patch: RevisePersonaPatch): Promise<Persona> {
    await this.ensureLoaded();
    const existing = this.cache.get(personaId);
    if (!existing) throw new Error(`Persona not found: ${personaId}`);
    const revised = revisePersona(existing, patch);
    this.cache.set(personaId, revised);
    this.writePersona(revised);
    return revised;
  }

  public async dismiss(personaId: string): Promise<void> {
    await this.ensureLoaded();
    const dir = path.join(this.personasDir, personaId);
    fs.rmSync(dir, { recursive: true, force: true });
    this.cache.delete(personaId);
  }

  private initialized = false;

  private async ensureLoaded(): Promise<void> {
    if (!this.initialized) await this.initialize();
  }

  private async loadAll(): Promise<void> {
    const entries = readDirectories(this.personasDir);
    for (const entry of entries) {
      const file = path.join(this.personasDir, entry, 'persona.json');
      if (!fs.existsSync(file)) continue;
      const parsed = parsePersonaFile(file);
      if (parsed) this.cache.set(parsed.id, toDomainPersona(parsed));
    }
  }

  private async migrateLegacyIfNeeded(): Promise<void> {
    if (!fs.existsSync(this.legacyBotsDir)) return;
    const entries = readDirectories(this.legacyBotsDir);
    for (const entry of entries) {
      if (this.cache.has(entry)) continue;
      const legacyFile = path.join(this.legacyBotsDir, entry, 'persona.json');
      if (!fs.existsSync(legacyFile)) continue;
      const legacy = readLegacyFile(legacyFile);
      if (!legacy) continue;
      const migrated = migrateLegacyPersonaToV2(legacy);
      const persona = toDomainPersona(migrated);
      this.cache.set(persona.id, persona);
      this.writePersona(persona);
    }
  }

  private writePersona(persona: Persona): void {
    const dir = path.join(this.personasDir, persona.id);
    fs.mkdirSync(dir, { recursive: true });
    const record = toRecord(persona);
    const tmp = path.join(dir, `persona.${Date.now()}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8');
    fs.renameSync(tmp, path.join(dir, 'persona.json'));
    fs.writeFileSync(path.join(dir, 'IDENTITY.md'), `# ${persona.displayName}\n\n${persona.vocation}\n`, 'utf8');
    fs.writeFileSync(path.join(dir, 'SOUL.md'), persona.systemPrompt, 'utf8');
  }
}

function readDirectories(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

function parsePersonaFile(file: string): PersonaV2Record | null {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const json = JSON.parse(raw) as Record<string, unknown>;
    if (json.version === 2) return PersonaV2Schema.parse(json);
    return null;
  } catch {
    return null;
  }
}

function readLegacyFile(file: string): import('../../domain/personas/schemas.js').LegacyPersonaV1 | null {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw) as import('../../domain/personas/schemas.js').LegacyPersonaV1;
    if (!parsed.id || !parsed.name || !parsed.systemPrompt) return null;
    return parsed;
  } catch {
    return null;
  }
}

function toRecord(persona: Persona): PersonaV2Record {
  return {
    version: 2,
    id: persona.id,
    displayName: persona.displayName,
    vocation: persona.vocation,
    summary: persona.summary,
    systemPrompt: persona.systemPrompt,
    modelPreference: persona.modelPreference,
    allowedTools: persona.allowedTools ? [...persona.allowedTools] : null,
    allowedDomains: persona.allowedDomains ? [...persona.allowedDomains] : null,
    isolationMode: persona.isolationMode,
    posture: { ...persona.posture },
    face: persona.face,
    home: persona.home,
    habits: [...persona.habits],
    presentation: persona.presentation,
    createdAt: persona.createdAt,
    updatedAt: persona.updatedAt,
  };
}
