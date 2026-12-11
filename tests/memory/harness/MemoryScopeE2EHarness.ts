/**
 * Harness of the end-to-end suite of the memory scope.
 *
 * The suite runs the real parts: the real store over a private SQLite
 * database, the real evidence service over the same database, the real
 * resolver, the real write decision, the real read path with the relevance
 * gate, and the real doctor over the real adapters. Only the authority over
 * projects is a double, because it lives outside this process: it answers
 * with the projects it was given, and it can be taken offline at any moment.
 *
 * The database is private: the facts a test writes never reach the plane of
 * the operator, and the plane of the operator never reaches the test.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { config } from '../../../src/shared/config/index.js';
import { Database } from '../../../src/shared/infrastructure/storage/Database.js';
import { EpisodicMemoryBridge } from '../../../src/domain/memory/application/context-engine/EpisodicMemoryBridge.js';
import { MemoryScopeDoctorService } from '../../../src/domain/memory/application/doctor/MemoryScopeDoctorService.js';
import { MemoryDoctorEvidenceAdapter } from '../../../src/domain/memory/infrastructure/doctor/MemoryDoctorEvidenceAdapter.js';
import { MemoryDoctorSqliteAdapter } from '../../../src/domain/memory/infrastructure/doctor/MemoryDoctorSqliteAdapter.js';
import { MemoryReceiptCatalog } from '../../../src/domain/memory/infrastructure/doctor/MemoryReceiptCatalog.js';
import { MemoryScopeProvider } from '../../../src/domain/memory/application/scope/MemoryScopeProvider.js';
import { MemoryScopeResolver } from '../../../src/domain/memory/application/scope/MemoryScopeResolver.js';
import type { ProjectFactsPort } from '../../../src/domain/memory/application/scope/MemoryScopeResolver.js';
import { MemoryRelevanceGateService } from '../../../src/domain/memory/application/scope/MemoryRelevanceGateService.js';
import { MemoryWriteScopeResolver } from '../../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';
import type { MemoryEvidencePort } from '../../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';
import { SessionAnchorService } from '../../../src/domain/memory/application/scope/SessionAnchorService.js';
import type { MemoryClassifierVerdict } from '../../../src/domain/memory/domain/scope/MemoryWriteEvidence.js';
import { canonicalScopeId, createProjectScope } from '../../../src/domain/memory/domain/scope/MemoryScope.js';
import { profileScopeId } from '../../../src/domain/memory/domain/scope/MemoryScopeLadder.js';
import { MemoryService } from '../../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import { createMemoryCitation } from '../../../src/domain/memory/domain/MemoryCitation.js';
import { MemoryEvidenceService } from '../../../src/domain/memory/infrastructure/workspace/MemoryEvidenceService.js';
import { RepositorySignatureReader } from '../../../src/domain/memory/infrastructure/workspace/RepositorySignatureReader.js';

/** A project of the profile, as the authority over projects reports it. */
export type E2EProject = {
  readonly projectId: string;
  rootPath: string;
};

/** The classifier of the write path, when the test replaces it. */
export type E2EClassifier = (input: {
  userId: string;
  key: string;
  value: string;
  category: string;
  scopeId: string;
}) => Promise<MemoryClassifierVerdict | null>;

/**
 * The authority over projects, as a double.
 *
 * It knows the projects of the profile and where they live. It can lose the
 * folders - the registry knows the project, the machine does not know where
 * it is - and it can answer for a different active project, the way the
 * gateway does when the operator switches projects.
 */
class AuthorityOverProjects implements ProjectFactsPort {
  public activeProjectId: string | null;
  /** False when the authority knows the projects but not where they live. */
  public foldersKnown = true;

  constructor(
    public readonly projects: E2EProject[],
    activeProjectId: string | null,
  ) {
    this.activeProjectId = activeProjectId;
  }

  public async projectForCwd(
    _profileId: string,
    cwd: string,
  ): Promise<{ projectId: string | null; cwd: string; branch?: string | null } | null> {
    const folder = path.resolve(cwd);
    const project = this.projects.find((candidate) => isInside(candidate.rootPath, folder));
    return { projectId: project?.projectId ?? null, cwd: folder };
  }

  public async activeProjectForProfile(_profileId: string): Promise<string | null> {
    return this.activeProjectId;
  }

  public async projectRootFor(_profileId: string, projectId: string): Promise<string | null> {
    if (!this.foldersKnown) {
      return null;
    }
    return this.projects.find((candidate) => candidate.projectId === projectId)?.rootPath ?? null;
  }

  public async projectsForProfile(
    _profileId: string,
  ): Promise<readonly { projectId: string; rootPath: string | null }[]> {
    return this.projects.map((project) => ({
      projectId: project.projectId,
      rootPath: this.foldersKnown ? project.rootPath : null,
    }));
  }

  /**
   * The project moved to another folder.
   *
   * The identity of a project is not its path: the authority keeps the same
   * project id and reports where it lives now.
   */
  public moveProject(projectId: string, rootPath: string): void {
    const project = this.projects.find((candidate) => candidate.projectId === projectId);
    if (!project) {
      throw new Error(`the authority knows no project "${projectId}"`);
    }
    project.rootPath = rootPath;
  }
}

/** Whether a folder lies inside a root. The comparison follows the platform. */
const isInside = (root: string, candidate: string): boolean => {
  const normalizedRoot = path.resolve(root).toLowerCase();
  const normalizedCandidate = path.resolve(candidate).toLowerCase();
  return (
    normalizedCandidate === normalizedRoot ||
    normalizedCandidate.startsWith(`${normalizedRoot}${path.sep}`)
  );
};

/** The harness of the end-to-end suite of the memory scope. */
export class MemoryScopeE2EHarness {
  public readonly profileId = 'p1';
  public readonly projects: readonly E2EProject[];
  public readonly db: Database;
  public readonly memoryService: MemoryService;
  public readonly resolver: MemoryScopeResolver;
  public readonly anchorService: SessionAnchorService;
  public readonly gate: MemoryRelevanceGateService;
  public readonly bridge: EpisodicMemoryBridge;
  public readonly doctor: MemoryScopeDoctorService;
  public readonly provider: MemoryScopeProvider;

  private readonly authority: AuthorityOverProjects;
  private readonly evidence: MemoryEvidenceService;
  private readonly evidencePort: MemoryEvidencePort;
  private readonly sandbox: string;
  private readonly originalDbPath: string;
  private clock: Date;
  private classifier: E2EClassifier | null = null;

  private constructor(options: {
    sandbox: string;
    db: Database;
    originalDbPath: string;
    projects: readonly E2EProject[];
    authority: AuthorityOverProjects;
    evidence: MemoryEvidenceService;
    clock: Date;
  }) {
    this.sandbox = options.sandbox;
    this.db = options.db;
    this.originalDbPath = options.originalDbPath;
    this.projects = options.projects;
    this.authority = options.authority;
    this.evidence = options.evidence;
    this.clock = options.clock;

    this.memoryService = new MemoryService({
      db: options.db,
      now: () => this.clock,
    });

    this.resolver = new MemoryScopeResolver({ projectFacts: this.authority });
    this.anchorService = new SessionAnchorService(this.resolver, new RepositorySignatureReader());

    this.evidencePort = {
      boundEntitiesFor: (input) => this.evidence.boundEntitiesFor(input),
      distinctAnchorsFor: (input) => this.evidence.distinctAnchorsFor(input),
      classify: async (input) => (this.classifier ? this.classifier(input) : null),
    };

    this.gate = new MemoryRelevanceGateService(this.resolver, this.evidencePort);
    this.provider = new MemoryScopeProvider(
      this.resolver,
      this.profileId,
      new MemoryWriteScopeResolver(this.evidencePort),
    );

    this.bridge = new EpisodicMemoryBridge({ autoPersist: true, autoRecall: true });
    this.bridge.attach(this.memoryService, this.gate);

    this.doctor = new MemoryScopeDoctorService(
      new MemoryDoctorSqliteAdapter(async () => this.db),
      new MemoryReceiptCatalog(),
      new MemoryDoctorEvidenceAdapter(this.resolver, this.evidence),
      null,
      () => this.clock,
    );
  }

  /**
   * Builds the harness over a private database and two projects.
   *
   * The projects are real folders with a real file: the evidence that binds a
   * fact to a project is a path inside them, and a path that does not exist
   * would prove nothing.
   */
  public static async create(options: { activeProjectId?: string | null } = {}): Promise<MemoryScopeE2EHarness> {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-memory-e2e-'));
    const originalDbPath = config.dbPath;
    config.dbPath = path.join(sandbox, 'data', 'zavorth.db');
    const db = await Database.getInstance();

    const projects: E2EProject[] = [
      { projectId: 'proj-api', rootPath: path.join(sandbox, 'projects', 'api') },
      { projectId: 'proj-web', rootPath: path.join(sandbox, 'projects', 'web') },
    ];
    for (const project of projects) {
      fs.mkdirSync(path.join(project.rootPath, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(project.rootPath, 'src', 'deploy.ts'),
        `export const project = '${project.projectId}';\n`,
        'utf8',
      );
    }

    const authority = new AuthorityOverProjects(
      projects,
      options.activeProjectId === undefined ? 'proj-api' : options.activeProjectId,
    );
    const evidence = new MemoryEvidenceService(async () => db);
    // The clock of the plane is the clock of the machine: the facts are
    // written when the test writes them, and the collector measures the idle
    // time against that same clock.
    const clock = new Date();

    const harness = new MemoryScopeE2EHarness({
      sandbox,
      db,
      originalDbPath,
      projects,
      authority,
      evidence,
      clock,
    });
    await harness.memoryService.init();
    return harness;
  }

  /** The scope of a project of the profile. */
  public scopeIdOf(projectId: string): string {
    return canonicalScopeId(createProjectScope({ profileId: this.profileId, projectId }));
  }

  /** The scope of the personal profile of the operator. */
  public get profileScopeId(): string {
    return profileScopeId(this.profileId);
  }

  /** The folder of a project of the profile. */
  public rootOf(projectId: string): string {
    const project = this.authority.projects.find((candidate) => candidate.projectId === projectId);
    if (!project) {
      throw new Error(`the harness knows no project "${projectId}"`);
    }
    return project.rootPath;
  }

  /**
   * The folder of a project moved, and the authority followed it.
   *
   * The folder was already moved on disk by the caller: the authority only
   * learns where the project lives now.
   */
  public renameProject(projectId: string, rootPath: string): void {
    this.authority.moveProject(projectId, rootPath);
  }

  /** The project the operator works in right now. */
  public setActiveProject(projectId: string | null): void {
    this.authority.activeProjectId = projectId;
  }

  /**
   * Whether the authority knows where the projects live.
   *
   * False is the situation of a machine that knows the registry of projects
   * but not their folders: the write then has no evidence to classify with,
   * and a broken classifier is free to place the fact wherever it wants.
   */
  public setFoldersKnown(known: boolean): void {
    this.authority.foldersKnown = known;
  }

  /** Replaces the classifier of the write path. */
  public setClassifier(classifier: E2EClassifier | null): void {
    this.classifier = classifier;
  }

  /** Moves the clock of the plane. */
  public advanceClock(days: number): void {
    this.clock = new Date(this.clock.getTime() + days * 24 * 60 * 60 * 1000);
  }

  /** The current instant of the plane. */
  public now(): Date {
    return new Date(this.clock);
  }

  /**
   * Writes a fact the way the runtime writes one: the scope is decided from
   * the evidence, the decision travels with the fact, and the fact is never
   * rejected because of the scope it landed in.
   */
  public async write(input: {
    userId: string;
    key: string;
    value: string;
    category?: string;
    sessionId?: string;
  }): Promise<{ scopeId: string; level: string; reason: string; confidence: number }> {
    const decision = await this.provider.writeScopeFor({
      userId: input.userId,
      key: input.key,
      value: input.value,
      category: input.category ?? 'general',
    });

    await this.memoryService.remember(
      input.userId,
      input.key,
      input.value,
      input.category ?? 'general',
      {
        scopeId: decision.scopeId,
        // Every durable fact carries the artifacts that justify it; the
        // harness writes exactly the way the runtime writes.
        citation: createMemoryCitation({
          origin: 'system',
          eventIds: [`e2e-write:${input.userId}:${input.key}:${this.clock.toISOString()}`],
          references: [decision.scopeId],
        }),
        metadata: {
          scopeDecision: decision,
          ...(input.sessionId ? { sessionId: input.sessionId } : {}),
        },
      },
    );

    return decision;
  }

  /**
   * Reads the way the runtime reads one: the ladder of the anchor of the
   * session, the gate of the shared scope, and the hits the read earned.
   */
  public async recall(input: {
    userId: string;
    query: string;
    sessionId: string;
    cwd?: string;
  }): Promise<{ keys: string[]; scopes: string[] }> {
    const anchor = await this.anchorService.anchorFor({
      sessionId: input.sessionId,
      surface: 'cli',
      profileId: this.profileId,
      cwd: input.cwd ?? this.rootOf(this.authority.activeProjectId ?? 'proj-api'),
    });
    const scopes = this.resolver.recallScopeIds(anchor.scope);
    const result = await this.bridge.recall(input.query, input.userId, scopes);
    return { keys: result.memories.map((memory) => memory.key), scopes };
  }

  /** The rows of the plane, as the database holds them. */
  public rows(userId: string): Array<{
    id: number;
    scopeId: string;
    key: string;
    deletedAt: string | null;
    lastRecalledAt: string | null;
    recallCount: number;
  }> {
    return this.db
      .all<{
        id: number;
        scope_id: string;
        key: string;
        deleted_at: string | null;
        last_recalled_at: string | null;
        recall_count: number;
      }>(
        'SELECT id, scope_id, key, deleted_at, last_recalled_at, recall_count FROM user_memory WHERE user_id = ? ORDER BY id',
        [userId],
      )
      .map((row) => ({
        id: row.id,
        scopeId: row.scope_id,
        key: row.key,
        deletedAt: row.deleted_at || null,
        lastRecalledAt: row.last_recalled_at || null,
        recallCount: Number(row.recall_count || 0),
      }));
  }

  /** Closes the database and removes the sandbox of the test. */
  public dispose(): void {
    Database.resetForTests();
    config.dbPath = this.originalDbPath;
    try {
      fs.rmSync(this.sandbox, { recursive: true, force: true });
    } catch {
      // The sandbox is a temporary folder: its residue must not fail a test.
    }
  }
}
