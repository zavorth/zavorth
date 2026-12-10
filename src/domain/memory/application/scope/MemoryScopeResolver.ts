/**
 * Memory scope resolution — the application service that answers "which scope
 * does this session read from and write to?".
 *
 * It owns two things:
 * - the session anchor registry, so a session keeps the scope it started in;
 * - the profile fallback, so a channel with no project still lands on a real
 *   scope (the personal one) instead of an unscoped global.
 *
 * The gateway owns the truth about projects. This service never guesses it:
 * it asks through {@link ProjectFactsPort} and degrades to the personal scope
 * when the gateway cannot answer. Degrading is safe because the personal scope
 * belongs to one profile and one actor only.
 */

import {
  MemoryScope,
  canonicalScopeId,
  createProfileScope,
  createProjectScope,
  parseScopeId,
} from '../../domain/scope/MemoryScope.js';
import {
  recallScopeIds,
  writeScopeId,
} from '../../domain/scope/MemoryScopeLadder.js';
import {
  SessionAnchorBinding,
  SessionAnchorFacts,
  SessionAnchorRegistry,
} from '../../domain/scope/SessionAnchorResolver.js';
import { logger } from '../../../../logger.js';

export class MemoryScopeResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MemoryScopeResolutionError';
  }
}

/** Project facts owned by the gateway, asked for and answered by RPC. */
export interface ProjectFactsPort {
  /** Project the gateway resolves for a working directory. */
  projectForCwd(
    profileId: string,
    cwd: string,
  ): Promise<{ projectId: string | null; cwd: string; branch?: string | null } | null>;
  /** Active project of the profile (projects.set_active / projects.db). */
  activeProjectForProfile(profileId: string): Promise<string | null>;
  /**
   * Where the project lives on this machine, when the gateway knows it.
   * Optional: a gateway that does not answer leaves the evidence gathering
   * without a root, and the write stays in the anchor.
   */
  projectRootFor?(profileId: string, projectId: string): Promise<string | null>;
  /**
   * The projects of the profile, with where they live.
   *
   * Optional: the list is what lets the read path tell a personal fact from a
   * fact of another project. A gateway that does not answer leaves the plane
   * without a project directory, and the gate then proves nothing.
   */
  projectsForProfile?(
    profileId: string,
  ): Promise<readonly { projectId: string; rootPath: string | null }[]>;
}

export type MemoryScopeResolverOptions = {
  projectFacts?: ProjectFactsPort | null;
  registry?: SessionAnchorRegistry;
};

export class MemoryScopeResolver {
  private readonly registry: SessionAnchorRegistry;
  private readonly projectFacts: ProjectFactsPort | null;

  constructor(options: MemoryScopeResolverOptions = {}) {
    this.registry = options.registry ?? new SessionAnchorRegistry();
    this.projectFacts = options.projectFacts ?? null;
  }

  /**
   * Resolve the anchor of a session. The first call fixes it: later calls with
   * different facts return the same anchor, so a session cannot change scope
   * half way through a conversation.
   */
  public anchorForSession(facts: SessionAnchorFacts): SessionAnchorBinding {
    return this.registry.bind(facts.sessionId, facts);
  }

  /** The anchor already fixed for a session, if any. */
  public anchorFor(sessionId: string): SessionAnchorBinding | null {
    return this.registry.anchorFor(sessionId);
  }

  /** Release the anchor of a finished session. */
  public releaseSession(sessionId: string): void {
    this.registry.release(sessionId);
  }

  /**
   * The scope of a profile when no session anchor is available (a channel with
   * no project, a tool call outside a conversation). It prefers the active
   * project of the profile and falls back to the personal scope.
   */
  public async scopeForProfile(profileId: string): Promise<MemoryScope> {
    const profile = String(profileId ?? '').trim();
    if (!profile) {
      throw new MemoryScopeResolutionError('memory scope resolution requires a non-empty profile id');
    }

    const activeProjectId = await this.activeProjectIdForProfile(profile);
    if (activeProjectId) {
      return createProjectScope({
        profileId: profile,
        projectId: activeProjectId,
        rootPath: await this.projectRootOf(profile, activeProjectId),
      });
    }
    return createProfileScope({ profileId: profile });
  }

  /**
   * The active project of the profile, as reported by the gateway.
   *
   * A gateway that cannot answer leaves the profile on its personal scope,
   * which is always valid: the question is whether the profile works in a
   * project right now, and an unanswered question is not a project.
   */
  public async activeProjectIdForProfile(profileId: string): Promise<string | null> {
    const profile = String(profileId ?? '').trim();
    if (!profile || !this.projectFacts) {
      return null;
    }
    try {
      const projectId = await this.projectFacts.activeProjectForProfile(profile);
      return typeof projectId === 'string' && projectId.trim().length > 0 ? projectId.trim() : null;
    } catch {
      // The gateway is unreachable: the personal scope keeps the memory safe.
      return null;
    }
  }

  /**
   * The project the gateway resolves for a working directory, if it can.
   *
   * The gateway owns the truth about projects: this service asks and takes
   * the answer, it never infers a project from a folder.
   */
  public async projectIdForCwd(profileId: string, cwd: string): Promise<string | null> {
    const profile = String(profileId ?? '').trim();
    const folder = String(cwd ?? '').trim();
    if (!profile || !folder || !this.projectFacts) {
      return null;
    }
    try {
      const resolved = await this.projectFacts.projectForCwd(profile, folder);
      const projectId = resolved?.projectId;
      return typeof projectId === 'string' && projectId.trim().length > 0
        ? projectId.trim()
        : null;
    } catch {
      // The gateway cannot answer: the anchor keeps working with what the
      // runtime knows.
      return null;
    }
  }

  /** Scopes a read may touch for the given scope, most specific first. */
  public recallScopeIds(scope: MemoryScope): string[] {
    return recallScopeIds(scope);
  }

  /** The scope a write belongs to for the given scope. */
  public writeScopeId(scope: MemoryScope): string {
    return writeScopeId(scope);
  }

  /** The canonical id of a scope. */
  public scopeIdOf(scope: MemoryScope): string {
    return canonicalScopeId(scope);
  }

  /**
   * Where the project of a scope lives, when the gateway knows it.
   *
   * The difference between "the project has no folder" and "I could not ask"
   * matters to the callers that verify the plane, so an unreachable gateway
   * is an error and a known-missing root is a null.
   */
  public async projectRootForScope(scopeId: string): Promise<string | null> {
    const parsed = parseScopeId(scopeId);
    if (!parsed || parsed.identity.kind !== 'project') {
      return null;
    }
    if (!this.projectFacts?.projectRootFor) {
      throw new MemoryScopeResolutionError(
        `the gateway does not know where the project of scope "${scopeId}" lives`,
      );
    }
    const root = await this.projectFacts.projectRootFor(
      parsed.identity.profileId,
      parsed.identity.projectId,
    );
    return typeof root === 'string' && root.trim().length > 0 ? root.trim() : null;
  }

  /**
   * The projects of the profile, as the gateway knows them.
   *
   * The list is what the read path needs to tell the operator's own facts
   * from the facts of another project, and what the doctor needs to re-home a
   * fact it finds in the shared scope.
   *
   * The answer distinguishes "the authority knows no project" from "the
   * authority could not be reached": the first is an empty list, the second
   * throws. A caller that degrades safely catches the failure; a caller that
   * reports what it knows skips the question instead of answering it.
   */
  public async projectsForProfile(
    profileId: string,
  ): Promise<readonly { projectId: string; rootPath: string | null }[]> {
    const profile = String(profileId ?? '').trim();
    if (!profile) {
      throw new MemoryScopeResolutionError('memory scope resolution requires a non-empty profile id');
    }
    if (!this.projectFacts?.projectsForProfile) {
      throw new MemoryScopeResolutionError(
        'the authority over projects does not answer for the projects of a profile',
      );
    }
    const projects = await this.projectFacts.projectsForProfile(profile);
    return projects.filter(
      (project) =>
        typeof project.projectId === 'string' && project.projectId.trim().length > 0,
    );
  }

  /**
   * Where the project lives, when the gateway knows it. A gateway that cannot
   * answer leaves the scope without a root: the evidence gathering then finds
   * nothing to prove, and the write stays in the anchor.
   */
  private async projectRootOf(profileId: string, projectId: string): Promise<string | null> {
    if (!this.projectFacts?.projectRootFor) {
      return null;
    }
    try {
      const rootPath = await this.projectFacts.projectRootFor(profileId, projectId);
      return typeof rootPath === 'string' && rootPath.trim().length > 0 ? rootPath.trim() : null;
    } catch {
      return null;
    }
  }
}
